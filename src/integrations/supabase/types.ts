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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      access_group_pages: {
        Row: {
          allowed: boolean
          group_id: string
          path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          group_id: string
          path: string
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          group_id?: string
          path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_group_pages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "access_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      access_groups: {
        Row: {
          cargos: string[]
          created_at: string
          id: string
          key: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          cargos?: string[]
          created_at?: string
          id?: string
          key: string
          name: string
          sort?: number
        }
        Update: {
          cargos?: string[]
          created_at?: string
          id?: string
          key?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      alm_access: {
        Row: {
          can_edit: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          can_edit?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      alm_events: {
        Row: {
          action: string
          actor_id: string | null
          after: Json | null
          at: string
          before: Json | null
          id: string
          item_id: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: string
          item_id?: string | null
          request_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: string
          item_id?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "alm_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_item_categories: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      alm_items: {
        Row: {
          active: boolean
          avg_cost: number
          ca_number: string | null
          ca_valid_until: string | null
          category: string | null
          cd_spot: Json | null
          code: string | null
          created_at: string
          created_by: string | null
          id: string
          is_epi: boolean
          kind: string
          last_cost: number | null
          min_qty: number | null
          name: string
          replace_days: number | null
          tag: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          avg_cost?: number
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_epi?: boolean
          kind?: string
          last_cost?: number | null
          min_qty?: number | null
          name: string
          replace_days?: number | null
          tag?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          avg_cost?: number
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_epi?: boolean
          kind?: string
          last_cost?: number | null
          min_qty?: number | null
          name?: string
          replace_days?: number | null
          tag?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      alm_locations: {
        Row: {
          aisle: string
          bay: number
          code: string | null
          id: string
          level: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          aisle: string
          bay: number
          code?: never
          id?: string
          level: number
          warehouse_id: string
        }
        Update: {
          aisle?: string
          bay?: number
          code?: never
          id?: string
          level?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_locations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_losses: {
        Row: {
          client_id: string | null
          collaborator_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          kind: string
          maintenance_id: string | null
          notes: string | null
          occurred_on: string
          qty: number
          toolbox_id: string | null
          total: number
          unit_cost: number
          warehouse_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          collaborator_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          kind: string
          maintenance_id?: string | null
          notes?: string | null
          occurred_on?: string
          qty: number
          toolbox_id?: string | null
          total: number
          unit_cost: number
          warehouse_id?: string | null
          work_id?: string | null
        }
        Update: {
          client_id?: string | null
          collaborator_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          kind?: string
          maintenance_id?: string | null
          notes?: string | null
          occurred_on?: string
          qty?: number
          toolbox_id?: string | null
          total?: number
          unit_cost?: number
          warehouse_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alm_losses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_maintenance_id_fkey"
            columns: ["maintenance_id"]
            isOneToOne: false
            referencedRelation: "alm_maintenance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_toolbox_id_fkey"
            columns: ["toolbox_id"]
            isOneToOne: false
            referencedRelation: "alm_toolboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_losses_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_maintenance: {
        Row: {
          collaborator_id: string | null
          created_at: string
          created_by: string | null
          expected_at: string | null
          id: string
          item_id: string
          qty: number
          reason: string
          repair_cost: number | null
          returned_at: string | null
          returned_qty: number | null
          scrapped_qty: number | null
          status: string
          supplier: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_at?: string | null
          id?: string
          item_id: string
          qty: number
          reason: string
          repair_cost?: number | null
          returned_at?: string | null
          returned_qty?: number | null
          scrapped_qty?: number | null
          status?: string
          supplier?: string | null
          warehouse_id: string
        }
        Update: {
          collaborator_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_at?: string | null
          id?: string
          item_id?: string
          qty?: number
          reason?: string
          repair_cost?: number | null
          returned_at?: string | null
          returned_qty?: number | null
          scrapped_qty?: number | null
          status?: string
          supplier?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_maintenance_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_maintenance_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_maintenance_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_movements: {
        Row: {
          actor_id: string | null
          at: string
          balance_after: number
          client_id: string | null
          collaborator_id: string | null
          delta: number
          doc: string | null
          epi_delivery_id: string | null
          id: string
          item_id: string
          kind: string
          loss_id: string | null
          maintenance_id: string | null
          notes: string | null
          origin: string
          purchase_item_id: string | null
          request_item_id: string | null
          toolbox_id: string | null
          total: number
          transfer_id: string | null
          unit_cost: number
          warehouse_id: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          at?: string
          balance_after: number
          client_id?: string | null
          collaborator_id?: string | null
          delta: number
          doc?: string | null
          epi_delivery_id?: string | null
          id?: string
          item_id: string
          kind: string
          loss_id?: string | null
          maintenance_id?: string | null
          notes?: string | null
          origin: string
          purchase_item_id?: string | null
          request_item_id?: string | null
          toolbox_id?: string | null
          total: number
          transfer_id?: string | null
          unit_cost: number
          warehouse_id: string
          work_id?: string | null
        }
        Update: {
          actor_id?: string | null
          at?: string
          balance_after?: number
          client_id?: string | null
          collaborator_id?: string | null
          delta?: number
          doc?: string | null
          epi_delivery_id?: string | null
          id?: string
          item_id?: string
          kind?: string
          loss_id?: string | null
          maintenance_id?: string | null
          notes?: string | null
          origin?: string
          purchase_item_id?: string | null
          request_item_id?: string | null
          toolbox_id?: string | null
          total?: number
          transfer_id?: string | null
          unit_cost?: number
          warehouse_id?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alm_movements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_epi_delivery_id_fkey"
            columns: ["epi_delivery_id"]
            isOneToOne: false
            referencedRelation: "epi_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_loss_id_fkey"
            columns: ["loss_id"]
            isOneToOne: false
            referencedRelation: "alm_losses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_maintenance_id_fkey"
            columns: ["maintenance_id"]
            isOneToOne: false
            referencedRelation: "alm_maintenance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_purchase_item_id_fkey"
            columns: ["purchase_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "alm_request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_toolbox_id_fkey"
            columns: ["toolbox_id"]
            isOneToOne: false
            referencedRelation: "alm_toolboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_movements_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_req_seq: {
        Row: {
          last_number: number
          requester_key: string
        }
        ComputedFields: never
        Insert: {
          last_number?: number
          requester_key: string
        }
        Update: {
          last_number?: number
          requester_key?: string
        }
        Relationships: []
      }
      alm_request_items: {
        Row: {
          budget: number | null
          cancel_reason: string | null
          cc_code: string | null
          created_at: string
          description: string
          id: string
          item_id: string | null
          item_no: number
          notes: string | null
          photo_path: string | null
          purchase_item_id: string | null
          quantity: number
          request_id: string
          restock: boolean
          served_qty: number | null
          split_from: string | null
          status: string
          unit: string
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          cancel_reason?: string | null
          cc_code?: string | null
          created_at?: string
          description: string
          id?: string
          item_id?: string | null
          item_no: number
          notes?: string | null
          photo_path?: string | null
          purchase_item_id?: string | null
          quantity: number
          request_id: string
          restock?: boolean
          served_qty?: number | null
          split_from?: string | null
          status?: string
          unit: string
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          budget?: number | null
          cancel_reason?: string | null
          cc_code?: string | null
          created_at?: string
          description?: string
          id?: string
          item_id?: string | null
          item_no?: number
          notes?: string | null
          photo_path?: string | null
          purchase_item_id?: string | null
          quantity?: number
          request_id?: string
          restock?: boolean
          served_qty?: number | null
          split_from?: string | null
          status?: string
          unit?: string
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alm_request_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_request_items_purchase_item_id_fkey"
            columns: ["purchase_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "alm_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_request_items_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_requests: {
        Row: {
          cancel_reason: string | null
          cancelled: boolean
          category: string
          client_id: string
          created_at: string
          delivery_kind: string
          delivery_place: string | null
          id: string
          items_due: string
          justification: string
          nature: string
          notes: string | null
          number: string
          observer_ids: string[]
          priority: string
          purchase_request_ids: string[]
          requester_id: string
          requester_name: string
          sent_at: string | null
          seq: number
          warehouse_due: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled?: boolean
          category: string
          client_id: string
          created_at?: string
          delivery_kind?: string
          delivery_place?: string | null
          id?: string
          items_due: string
          justification: string
          nature: string
          notes?: string | null
          number: string
          observer_ids?: string[]
          priority: string
          purchase_request_ids?: string[]
          requester_id: string
          requester_name: string
          sent_at?: string | null
          seq: number
          warehouse_due: string
          warehouse_id: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled?: boolean
          category?: string
          client_id?: string
          created_at?: string
          delivery_kind?: string
          delivery_place?: string | null
          id?: string
          items_due?: string
          justification?: string
          nature?: string
          notes?: string | null
          number?: string
          observer_ids?: string[]
          priority?: string
          purchase_request_ids?: string[]
          requester_id?: string
          requester_name?: string
          sent_at?: string | null
          seq?: number
          warehouse_due?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_requests_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_stock: {
        Row: {
          item_id: string
          location_id: string | null
          min_qty: number | null
          qty: number
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          location_id?: string | null
          min_qty?: number | null
          qty?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          item_id?: string
          location_id?: string | null
          min_qty?: number | null
          qty?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_stock_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_stock_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "alm_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_stock_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_toolbox_items: {
        Row: {
          item_id: string
          qty: number
          toolbox_id: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          qty?: number
          toolbox_id: string
        }
        Update: {
          item_id?: string
          qty?: number
          toolbox_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alm_toolbox_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_toolbox_items_toolbox_id_fkey"
            columns: ["toolbox_id"]
            isOneToOne: false
            referencedRelation: "alm_toolboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_toolboxes: {
        Row: {
          active: boolean
          client_id: string | null
          closed_at: string | null
          collaborator_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
          warehouse_id: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_id?: string | null
          closed_at?: string | null
          collaborator_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
          warehouse_id: string
          work_id?: string | null
        }
        Update: {
          active?: boolean
          client_id?: string | null
          closed_at?: string | null
          collaborator_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
          warehouse_id?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alm_toolboxes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_toolboxes_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_toolboxes_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alm_toolboxes_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      alm_warehouses: {
        Row: {
          active: boolean
          cc_code: string | null
          client_id: string | null
          created_at: string
          id: string
          kind: string
          name: string
          substitute_id: string | null
          titular_id: string
          updated_at: string
          valida_cc: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cc_code?: string | null
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          name: string
          substitute_id?: string | null
          titular_id: string
          updated_at?: string
          valida_cc?: string | null
        }
        Update: {
          active?: boolean
          cc_code?: string | null
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          name?: string
          substitute_id?: string | null
          titular_id?: string
          updated_at?: string
          valida_cc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alm_warehouses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_asset_values: {
        Row: {
          acquired_at: string | null
          acquisition_value: number
          item_id: string
          rental_value_month: number
          replacement_value: number
          updated_at: string
          useful_life_months: number
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string | null
          acquisition_value?: number
          item_id: string
          rental_value_month?: number
          replacement_value?: number
          updated_at?: string
          useful_life_months?: number
        }
        Update: {
          acquired_at?: string | null
          acquisition_value?: number
          item_id?: string
          rental_value_month?: number
          replacement_value?: number
          updated_at?: string
          useful_life_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "andam_asset_values_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_flow_roles: {
        Row: {
          key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      andam_inventory: {
        Row: {
          client_id: string | null
          created_at: string
          finalized_at: string | null
          finalized_by: string | null
          id: string
          inventory_date: string
          location: string
          notes: string | null
          number: number
          status: string
          updated_at: string
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          inventory_date?: string
          location?: string
          notes?: string | null
          number?: number
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          client_id?: string | null
          created_at?: string
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          inventory_date?: string
          location?: string
          notes?: string | null
          number?: number
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_inventory_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_inventory_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_inventory_items: {
        Row: {
          counted_qty: number | null
          id: string
          inventory_id: string
          item_id: string
          notes: string | null
          system_qty: number
        }
        ComputedFields: never
        Insert: {
          counted_qty?: number | null
          id?: string
          inventory_id: string
          item_id: string
          notes?: string | null
          system_qty?: number
        }
        Update: {
          counted_qty?: number | null
          id?: string
          inventory_id?: string
          item_id?: string
          notes?: string | null
          system_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "andam_inventory_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "andam_inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_inventory_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_items: {
        Row: {
          active: boolean
          category: string | null
          code: string | null
          created_at: string
          description: string | null
          id: string
          min_stock: number
          name: string
          notes: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          min_stock?: number
          name: string
          notes?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          min_stock?: number
          name?: string
          notes?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      andam_movements: {
        Row: {
          created_at: string
          from_client_id: string | null
          from_location: string | null
          from_work_id: string | null
          id: string
          inventory_id: string | null
          item_id: string
          kind: string
          notes: string | null
          quantity: number
          to_client_id: string | null
          to_location: string | null
          to_work_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_client_id?: string | null
          from_location?: string | null
          from_work_id?: string | null
          id?: string
          inventory_id?: string | null
          item_id: string
          kind: string
          notes?: string | null
          quantity: number
          to_client_id?: string | null
          to_location?: string | null
          to_work_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          from_client_id?: string | null
          from_location?: string | null
          from_work_id?: string | null
          id?: string
          inventory_id?: string | null
          item_id?: string
          kind?: string
          notes?: string | null
          quantity?: number
          to_client_id?: string | null
          to_location?: string | null
          to_work_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_request_events: {
        Row: {
          action: string
          created_at: string
          from_stage: string | null
          id: string
          note: string | null
          request_id: string
          to_stage: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          from_stage?: string | null
          id?: string
          note?: string | null
          request_id: string
          to_stage?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          from_stage?: string | null
          id?: string
          note?: string | null
          request_id?: string
          to_stage?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "andam_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_request_items: {
        Row: {
          id: string
          item_id: string
          purchase_status: string | null
          request_id: string
          requested_qty: number
          separated_qty: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          purchase_status?: string | null
          request_id: string
          requested_qty: number
          separated_qty?: number
        }
        Update: {
          id?: string
          item_id?: string
          purchase_status?: string | null
          request_id?: string
          requested_qty?: number
          separated_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "andam_request_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "andam_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_requests: {
        Row: {
          client_id: string
          created_at: string
          flow_stage: string
          id: string
          needed_date: string | null
          notes: string | null
          number: number
          priority: string
          request_date: string
          status: string
          updated_at: string
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          flow_stage?: string
          id?: string
          needed_date?: string | null
          notes?: string | null
          number?: number
          priority?: string
          request_date?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          flow_stage?: string
          id?: string
          needed_date?: string | null
          notes?: string | null
          number?: number
          priority?: string
          request_date?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_requests_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_romaneio_items: {
        Row: {
          id: string
          item_id: string
          requested_qty: number
          ret_bom: number
          ret_danificado: number
          ret_inutilizado: number
          ret_manutencao: number
          ret_quebrado: number
          romaneio_id: string
          sent_qty: number
          separated_qty: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          requested_qty?: number
          ret_bom?: number
          ret_danificado?: number
          ret_inutilizado?: number
          ret_manutencao?: number
          ret_quebrado?: number
          romaneio_id: string
          sent_qty?: number
          separated_qty?: number
        }
        Update: {
          id?: string
          item_id?: string
          requested_qty?: number
          ret_bom?: number
          ret_danificado?: number
          ret_inutilizado?: number
          ret_manutencao?: number
          ret_quebrado?: number
          romaneio_id?: string
          sent_qty?: number
          separated_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "andam_romaneio_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_romaneio_items_romaneio_id_fkey"
            columns: ["romaneio_id"]
            isOneToOne: false
            referencedRelation: "andam_romaneios"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_romaneios: {
        Row: {
          client_id: string
          created_at: string
          id: string
          kind: string
          notes: string | null
          number: number
          received_at: string | null
          request_id: string | null
          returned_at: string | null
          romaneio_date: string
          sent_at: string | null
          status: string
          updated_at: string
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          kind?: string
          notes?: string | null
          number?: number
          received_at?: string | null
          request_id?: string | null
          returned_at?: string | null
          romaneio_date?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          kind?: string
          notes?: string | null
          number?: number
          received_at?: string | null
          request_id?: string | null
          returned_at?: string | null
          romaneio_date?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_romaneios_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_romaneios_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "andam_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_romaneios_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_stock: {
        Row: {
          client_id: string | null
          id: string
          item_id: string
          location: string
          quantity: number
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          id?: string
          item_id: string
          location: string
          quantity?: number
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          client_id?: string | null
          id?: string
          item_id?: string
          location?: string
          quantity?: number
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_stock_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_stock_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_stock_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_structure_items: {
        Row: {
          id: string
          item_id: string
          quantity: number
          structure_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          quantity?: number
          structure_id: string
        }
        Update: {
          id?: string
          item_id?: string
          quantity?: number
          structure_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "andam_structure_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "andam_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_structure_items_structure_id_fkey"
            columns: ["structure_id"]
            isOneToOne: false
            referencedRelation: "andam_structures"
            referencedColumns: ["id"]
          },
        ]
      }
      andam_structures: {
        Row: {
          art_file_path: string | null
          art_number: string | null
          assembled_at: string | null
          client_id: string
          created_at: string
          created_by: string | null
          dismantled_at: string | null
          has_project_art: boolean
          id: string
          inspection_valid_until: string | null
          location_desc: string | null
          notes: string | null
          order_code: string | null
          photos: NonNullable<Json>
          project_file_path: string | null
          project_number: string | null
          released_at: string | null
          responsible: string | null
          status: string
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          art_file_path?: string | null
          art_number?: string | null
          assembled_at?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          dismantled_at?: string | null
          has_project_art?: boolean
          id?: string
          inspection_valid_until?: string | null
          location_desc?: string | null
          notes?: string | null
          order_code?: string | null
          photos?: NonNullable<Json>
          project_file_path?: string | null
          project_number?: string | null
          released_at?: string | null
          responsible?: string | null
          status?: string
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          art_file_path?: string | null
          art_number?: string | null
          assembled_at?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          dismantled_at?: string | null
          has_project_art?: boolean
          id?: string
          inspection_valid_until?: string | null
          location_desc?: string | null
          notes?: string | null
          order_code?: string | null
          photos?: NonNullable<Json>
          project_file_path?: string | null
          project_number?: string | null
          released_at?: string | null
          responsible?: string | null
          status?: string
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "andam_structures_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "andam_structures_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          client_booked: boolean
          client_id: string | null
          collaborator_id: string
          completed_at: string | null
          completed_date: string | null
          completed_time: string | null
          created_at: string
          id: string
          needs_transport: boolean
          notes: string | null
          original_date: string | null
          original_time: string | null
          pays_transport_voucher: boolean
          reschedules: NonNullable<Json>
          scheduled_date: string
          scheduled_time: string | null
          status: string
          training_id: string | null
          type: string
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_booked?: boolean
          client_id?: string | null
          collaborator_id: string
          completed_at?: string | null
          completed_date?: string | null
          completed_time?: string | null
          created_at?: string
          id?: string
          needs_transport?: boolean
          notes?: string | null
          original_date?: string | null
          original_time?: string | null
          pays_transport_voucher?: boolean
          reschedules?: NonNullable<Json>
          scheduled_date: string
          scheduled_time?: string | null
          status?: string
          training_id?: string | null
          type: string
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          client_booked?: boolean
          client_id?: string | null
          collaborator_id?: string
          completed_at?: string | null
          completed_date?: string | null
          completed_time?: string | null
          created_at?: string
          id?: string
          needs_transport?: boolean
          notes?: string | null
          original_date?: string | null
          original_time?: string | null
          pays_transport_voucher?: boolean
          reschedules?: NonNullable<Json>
          scheduled_date?: string
          scheduled_time?: string | null
          status?: string
          training_id?: string | null
          type?: string
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      asos: {
        Row: {
          collaborator_id: string
          created_at: string
          exam_date: string
          expires_at: string
          id: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          exam_date: string
          expires_at?: never
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          exam_date?: string
          expires_at?: never
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asos_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_lists: {
        Row: {
          id: string
          issued_at: string
          issued_by: string | null
          snapshot: NonNullable<Json>
          training_date: string
          training_id: string
          tst_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          snapshot: NonNullable<Json>
          training_date: string
          training_id: string
          tst_id?: string | null
          version?: number
        }
        Update: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          snapshot?: NonNullable<Json>
          training_date?: string
          training_id?: string
          tst_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "attendance_lists_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_lists_tst_id_fkey"
            columns: ["tst_id"]
            isOneToOne: false
            referencedRelation: "tst_instructors"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          new_data: Json | null
          old_data: Json | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          user_id?: string | null
        }
        Relationships: []
      }
      backup_alm_items_20261216: {
        Row: {
          active: boolean | null
          avg_cost: number | null
          ca_number: string | null
          ca_valid_until: string | null
          category: string | null
          cd_spot: Json | null
          code: string | null
          created_at: string | null
          created_by: string | null
          id: string | null
          is_epi: boolean | null
          kind: string | null
          last_cost: number | null
          min_qty: number | null
          name: string | null
          replace_days: number | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          avg_cost?: number | null
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string | null
          is_epi?: boolean | null
          kind?: string | null
          last_cost?: number | null
          min_qty?: number | null
          name?: string | null
          replace_days?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          avg_cost?: number | null
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string | null
          is_epi?: boolean | null
          kind?: string | null
          last_cost?: number | null
          min_qty?: number | null
          name?: string | null
          replace_days?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      backup_alm_items_20261216b: {
        Row: {
          active: boolean | null
          avg_cost: number | null
          ca_number: string | null
          ca_valid_until: string | null
          category: string | null
          cd_spot: Json | null
          code: string | null
          created_at: string | null
          created_by: string | null
          id: string | null
          is_epi: boolean | null
          kind: string | null
          last_cost: number | null
          min_qty: number | null
          name: string | null
          replace_days: number | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          avg_cost?: number | null
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string | null
          is_epi?: boolean | null
          kind?: string | null
          last_cost?: number | null
          min_qty?: number | null
          name?: string | null
          replace_days?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          avg_cost?: number | null
          ca_number?: string | null
          ca_valid_until?: string | null
          category?: string | null
          cd_spot?: Json | null
          code?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string | null
          is_epi?: boolean | null
          kind?: string | null
          last_cost?: number | null
          min_qty?: number | null
          name?: string | null
          replace_days?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      backup_alm_movements_20261216b: {
        Row: {
          actor_id: string | null
          at: string | null
          balance_after: number | null
          client_id: string | null
          collaborator_id: string | null
          delta: number | null
          doc: string | null
          epi_delivery_id: string | null
          id: string | null
          item_id: string | null
          kind: string | null
          loss_id: string | null
          maintenance_id: string | null
          notes: string | null
          origin: string | null
          purchase_item_id: string | null
          request_item_id: string | null
          toolbox_id: string | null
          total: number | null
          transfer_id: string | null
          unit_cost: number | null
          warehouse_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          at?: string | null
          balance_after?: number | null
          client_id?: string | null
          collaborator_id?: string | null
          delta?: number | null
          doc?: string | null
          epi_delivery_id?: string | null
          id?: string | null
          item_id?: string | null
          kind?: string | null
          loss_id?: string | null
          maintenance_id?: string | null
          notes?: string | null
          origin?: string | null
          purchase_item_id?: string | null
          request_item_id?: string | null
          toolbox_id?: string | null
          total?: number | null
          transfer_id?: string | null
          unit_cost?: number | null
          warehouse_id?: string | null
          work_id?: string | null
        }
        Update: {
          actor_id?: string | null
          at?: string | null
          balance_after?: number | null
          client_id?: string | null
          collaborator_id?: string | null
          delta?: number | null
          doc?: string | null
          epi_delivery_id?: string | null
          id?: string | null
          item_id?: string | null
          kind?: string | null
          loss_id?: string | null
          maintenance_id?: string | null
          notes?: string | null
          origin?: string | null
          purchase_item_id?: string | null
          request_item_id?: string | null
          toolbox_id?: string | null
          total?: number | null
          transfer_id?: string | null
          unit_cost?: number | null
          warehouse_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_alm_stock_20261216b: {
        Row: {
          item_id: string | null
          location_id: string | null
          min_qty: number | null
          qty: number | null
          updated_at: string | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          item_id?: string | null
          location_id?: string | null
          min_qty?: number | null
          qty?: number | null
          updated_at?: string | null
          warehouse_id?: string | null
        }
        Update: {
          item_id?: string | null
          location_id?: string | null
          min_qty?: number | null
          qty?: number | null
          updated_at?: string | null
          warehouse_id?: string | null
        }
        Relationships: []
      }
      backup_bandej_20261127_alloc: {
        Row: {
          collaborator_id: string | null
          confirmation_status:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string | null
          driver: boolean | null
          has_pending_requirement: boolean | null
          id: string | null
          notes: string | null
          overnight: boolean | null
          position_id: string | null
          schedule_id: string | null
          service_assigned: boolean | null
          sort_order: number | null
          source: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override: boolean | null
          updated_at: string | null
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_bandej_20261127_entries: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_bandej_20261127_rdos: {
        Row: {
          activities: string | null
          client_id: string | null
          created_at: string | null
          finalized_at: string | null
          id: string | null
          notes: string | null
          number: number | null
          report_date: string | null
          responsible_name: string | null
          schedule_id: string | null
          shift: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_calderaria_split_20261202_alloc: {
        Row: {
          collaborator_id: string | null
          confirmation_status:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string | null
          driver: boolean | null
          has_pending_requirement: boolean | null
          id: string | null
          notes: string | null
          overnight: boolean | null
          position_id: string | null
          schedule_id: string | null
          service_assigned: boolean | null
          sort_order: number | null
          source: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override: boolean | null
          updated_at: string | null
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_calderaria_split_20261202_entries: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_calderaria_split_20261202_items: {
        Row: {
          action: string | null
          category: string | null
          created_at: string | null
          description: string | null
          key: string | null
          notes: string | null
          order_number: string | null
          quote: string | null
          ref_month: string | null
          requester: string | null
          sheet_status: string | null
          source: string | null
          synced_order: string | null
          synced_value: number | null
          updated_at: string | null
          value: number | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          key?: string | null
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month?: string | null
          requester?: string | null
          sheet_status?: string | null
          source?: string | null
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string | null
          value?: number | null
          work_id?: string | null
        }
        Update: {
          action?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          key?: string | null
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month?: string | null
          requester?: string | null
          sheet_status?: string | null
          source?: string | null
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string | null
          value?: number | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_calderaria_split_20261202_notes: {
        Row: {
          amount: number | null
          cancelled: boolean | null
          cancelled_at: string | null
          client_name: string | null
          decision: Json | null
          difference_cents: number | null
          entry_id: string | null
          expected_cents: number | null
          id: string | null
          invoice_number: string | null
          issued_at: string | null
          last_attempt_at: string | null
          method: string | null
          order_number: string | null
          original: Json | null
          quote_number: string | null
          reason: string | null
          run_id: string | null
          source_key: string | null
          status: string | null
          tolerance_cents: number | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          cancelled?: boolean | null
          cancelled_at?: string | null
          client_name?: string | null
          decision?: Json | null
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string | null
          invoice_number?: string | null
          issued_at?: string | null
          last_attempt_at?: string | null
          method?: string | null
          order_number?: string | null
          original?: Json | null
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key?: string | null
          status?: string | null
          tolerance_cents?: number | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          cancelled?: boolean | null
          cancelled_at?: string | null
          client_name?: string | null
          decision?: Json | null
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string | null
          invoice_number?: string | null
          issued_at?: string | null
          last_attempt_at?: string | null
          method?: string | null
          order_number?: string | null
          original?: Json | null
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key?: string | null
          status?: string | null
          tolerance_cents?: number | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_calderaria_split_20261202_works: {
        Row: {
          active: boolean | null
          address: string | null
          budget_cost: number | null
          budget_items: Json | null
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean | null
          contract_months: number | null
          created_at: string | null
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean | null
          hh_rates: Json | null
          id: string | null
          is_stock: boolean | null
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean | null
          name: string | null
          neighborhood: string | null
          night_shift: boolean | null
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number | null
          orders: Json | null
          quote_number: string | null
          rdo_general: boolean | null
          rental_enabled: boolean | null
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"] | null
          supervisor_id: string | null
          updated_at: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      backup_industry_orders_20261110: {
        Row: {
          aliases: string[] | null
          amount: number | null
          client_name: string | null
          created_at: string | null
          id: string | null
          issue: string | null
          lines: Json | null
          manual_work_id: string | null
          order_date: string | null
          order_number: string | null
          raw_material: number | null
          ref_month: string | null
          service_code: string | null
          source_file: string | null
          splits: Json | null
          status: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[] | null
          amount?: number | null
          client_name?: string | null
          created_at?: string | null
          id?: string | null
          issue?: string | null
          lines?: Json | null
          manual_work_id?: string | null
          order_date?: string | null
          order_number?: string | null
          raw_material?: number | null
          ref_month?: string | null
          service_code?: string | null
          source_file?: string | null
          splits?: Json | null
          status?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          aliases?: string[] | null
          amount?: number | null
          client_name?: string | null
          created_at?: string | null
          id?: string | null
          issue?: string | null
          lines?: Json | null
          manual_work_id?: string | null
          order_date?: string | null
          order_number?: string | null
          raw_material?: number | null
          ref_month?: string | null
          service_code?: string | null
          source_file?: string | null
          splits?: Json | null
          status?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_klaus_costs_20261127: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_klaus_split_20261126_alloc: {
        Row: {
          collaborator_id: string | null
          confirmation_status:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string | null
          driver: boolean | null
          has_pending_requirement: boolean | null
          id: string | null
          notes: string | null
          overnight: boolean | null
          position_id: string | null
          schedule_id: string | null
          service_assigned: boolean | null
          sort_order: number | null
          source: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override: boolean | null
          updated_at: string | null
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_klaus_split_20261126_rdo_wf: {
        Row: {
          allocation_id: string | null
          break_minutes: number | null
          classified_at: string | null
          classified_by: string | null
          collaborator_id: string | null
          created_at: string | null
          entry_time: string | null
          exit_time: string | null
          final_classification: string | null
          id: string | null
          occurrence_status: string | null
          planned: boolean | null
          position_id: string | null
          present: boolean | null
          rdo_id: string | null
          report_date: string | null
          reported_note: string | null
          reported_reason: string | null
          updated_at: string | null
          work_id: string | null
          worked_hours: number | null
        }
        ComputedFields: never
        Insert: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Update: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Relationships: []
      }
      backup_klaus_split_20261126_rdos: {
        Row: {
          activities: string | null
          client_id: string | null
          created_at: string | null
          finalized_at: string | null
          id: string | null
          notes: string | null
          number: number | null
          report_date: string | null
          responsible_name: string | null
          schedule_id: string | null
          shift: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_klaus_split_20261126_vs: {
        Row: {
          adm_place: string | null
          client_id: string | null
          created_at: string | null
          driver_bonus: boolean | null
          driver_id: string | null
          driver_toggle: boolean | null
          external_place: string | null
          extra_client_ids: string[] | null
          extra_driver_ids: string[] | null
          extra_driver_toggles: boolean[] | null
          extra_km: number | null
          extra_places: string[] | null
          extra_requester_ids: string[] | null
          extra_work_ids: string[] | null
          id: string | null
          is_external: boolean | null
          is_maintenance: boolean | null
          is_suzano_local: boolean | null
          km: number | null
          maintenance_kind: string | null
          notes: string | null
          place_toll: number | null
          requester_id: string | null
          schedule_date: string | null
          trips: number | null
          updated_at: string | null
          vehicle_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          adm_place?: string | null
          client_id?: string | null
          created_at?: string | null
          driver_bonus?: boolean | null
          driver_id?: string | null
          driver_toggle?: boolean | null
          external_place?: string | null
          extra_client_ids?: string[] | null
          extra_driver_ids?: string[] | null
          extra_driver_toggles?: boolean[] | null
          extra_km?: number | null
          extra_places?: string[] | null
          extra_requester_ids?: string[] | null
          extra_work_ids?: string[] | null
          id?: string | null
          is_external?: boolean | null
          is_maintenance?: boolean | null
          is_suzano_local?: boolean | null
          km?: number | null
          maintenance_kind?: string | null
          notes?: string | null
          place_toll?: number | null
          requester_id?: string | null
          schedule_date?: string | null
          trips?: number | null
          updated_at?: string | null
          vehicle_id?: string | null
          work_id?: string | null
        }
        Update: {
          adm_place?: string | null
          client_id?: string | null
          created_at?: string | null
          driver_bonus?: boolean | null
          driver_id?: string | null
          driver_toggle?: boolean | null
          external_place?: string | null
          extra_client_ids?: string[] | null
          extra_driver_ids?: string[] | null
          extra_driver_toggles?: boolean[] | null
          extra_km?: number | null
          extra_places?: string[] | null
          extra_requester_ids?: string[] | null
          extra_work_ids?: string[] | null
          id?: string | null
          is_external?: boolean | null
          is_maintenance?: boolean | null
          is_suzano_local?: boolean | null
          km?: number | null
          maintenance_kind?: string | null
          notes?: string | null
          place_toll?: number | null
          requester_id?: string | null
          schedule_date?: string | null
          trips?: number | null
          updated_at?: string | null
          vehicle_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_klaus_split_20261126_works: {
        Row: {
          active: boolean | null
          address: string | null
          budget_cost: number | null
          budget_items: Json | null
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean | null
          contract_months: number | null
          created_at: string | null
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean | null
          hh_rates: Json | null
          id: string | null
          is_stock: boolean | null
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean | null
          name: string | null
          neighborhood: string | null
          night_shift: boolean | null
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number | null
          orders: Json | null
          quote_number: string | null
          rdo_general: boolean | null
          rental_enabled: boolean | null
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"] | null
          supervisor_id: string | null
          updated_at: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_alloc: {
        Row: {
          collaborator_id: string | null
          confirmation_status:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string | null
          driver: boolean | null
          has_pending_requirement: boolean | null
          id: string | null
          notes: string | null
          overnight: boolean | null
          position_id: string | null
          schedule_id: string | null
          service_assigned: boolean | null
          sort_order: number | null
          source: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override: boolean | null
          updated_at: string | null
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_entries: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_notes: {
        Row: {
          amount: number | null
          cancelled: boolean | null
          cancelled_at: string | null
          client_name: string | null
          decision: Json | null
          difference_cents: number | null
          entry_id: string | null
          expected_cents: number | null
          id: string | null
          invoice_number: string | null
          issued_at: string | null
          last_attempt_at: string | null
          method: string | null
          order_number: string | null
          original: Json | null
          quote_number: string | null
          reason: string | null
          run_id: string | null
          source_key: string | null
          status: string | null
          tolerance_cents: number | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          cancelled?: boolean | null
          cancelled_at?: string | null
          client_name?: string | null
          decision?: Json | null
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string | null
          invoice_number?: string | null
          issued_at?: string | null
          last_attempt_at?: string | null
          method?: string | null
          order_number?: string | null
          original?: Json | null
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key?: string | null
          status?: string | null
          tolerance_cents?: number | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          cancelled?: boolean | null
          cancelled_at?: string | null
          client_name?: string | null
          decision?: Json | null
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string | null
          invoice_number?: string | null
          issued_at?: string | null
          last_attempt_at?: string | null
          method?: string | null
          order_number?: string | null
          original?: Json | null
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key?: string | null
          status?: string | null
          tolerance_cents?: number | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_rdo_wf: {
        Row: {
          allocation_id: string | null
          break_minutes: number | null
          classified_at: string | null
          classified_by: string | null
          collaborator_id: string | null
          created_at: string | null
          entry_time: string | null
          exit_time: string | null
          final_classification: string | null
          id: string | null
          occurrence_status: string | null
          planned: boolean | null
          position_id: string | null
          present: boolean | null
          rdo_id: string | null
          report_date: string | null
          reported_note: string | null
          reported_reason: string | null
          updated_at: string | null
          work_id: string | null
          worked_hours: number | null
        }
        ComputedFields: never
        Insert: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Update: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_rdos: {
        Row: {
          activities: string | null
          client_id: string | null
          created_at: string | null
          finalized_at: string | null
          id: string | null
          notes: string | null
          number: number | null
          report_date: string | null
          responsible_name: string | null
          schedule_id: string | null
          shift: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc_20261127_works: {
        Row: {
          active: boolean | null
          address: string | null
          budget_cost: number | null
          budget_items: Json | null
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean | null
          contract_months: number | null
          created_at: string | null
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean | null
          hh_rates: Json | null
          id: string | null
          is_stock: boolean | null
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean | null
          name: string | null
          neighborhood: string | null
          night_shift: boolean | null
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number | null
          orders: Json | null
          quote_number: string | null
          rdo_general: boolean | null
          rental_enabled: boolean | null
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"] | null
          supervisor_id: string | null
          updated_at: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      backup_mars_conc2_20261127_alloc: {
        Row: {
          collaborator_id: string | null
          confirmation_status:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string | null
          driver: boolean | null
          has_pending_requirement: boolean | null
          id: string | null
          notes: string | null
          overnight: boolean | null
          position_id: string | null
          schedule_id: string | null
          service_assigned: boolean | null
          sort_order: number | null
          source: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override: boolean | null
          updated_at: string | null
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Update: {
          collaborator_id?: string | null
          confirmation_status?:
            | Database["public"]["Enums"]["confirmation_status"]
            | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string | null
          driver?: boolean | null
          has_pending_requirement?: boolean | null
          id?: string | null
          notes?: string | null
          overnight?: boolean | null
          position_id?: string | null
          schedule_id?: string | null
          service_assigned?: boolean | null
          sort_order?: number | null
          source?: Database["public"]["Enums"]["allocation_source"] | null
          travel_bonus_override?: boolean | null
          updated_at?: string | null
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc2_20261127_rdo_wf: {
        Row: {
          allocation_id: string | null
          break_minutes: number | null
          classified_at: string | null
          classified_by: string | null
          collaborator_id: string | null
          created_at: string | null
          entry_time: string | null
          exit_time: string | null
          final_classification: string | null
          id: string | null
          occurrence_status: string | null
          planned: boolean | null
          position_id: string | null
          present: boolean | null
          rdo_id: string | null
          report_date: string | null
          reported_note: string | null
          reported_reason: string | null
          updated_at: string | null
          work_id: string | null
          worked_hours: number | null
        }
        ComputedFields: never
        Insert: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Update: {
          allocation_id?: string | null
          break_minutes?: number | null
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string | null
          created_at?: string | null
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string | null
          occurrence_status?: string | null
          planned?: boolean | null
          position_id?: string | null
          present?: boolean | null
          rdo_id?: string | null
          report_date?: string | null
          reported_note?: string | null
          reported_reason?: string | null
          updated_at?: string | null
          work_id?: string | null
          worked_hours?: number | null
        }
        Relationships: []
      }
      backup_mars_conc2_20261127_rdos: {
        Row: {
          activities: string | null
          client_id: string | null
          created_at: string | null
          finalized_at: string | null
          id: string | null
          notes: string | null
          number: number | null
          report_date: string | null
          responsible_name: string | null
          schedule_id: string | null
          shift: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          activities?: string | null
          client_id?: string | null
          created_at?: string | null
          finalized_at?: string | null
          id?: string | null
          notes?: string | null
          number?: number | null
          report_date?: string | null
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_mars_conc2_20261127_works: {
        Row: {
          active: boolean | null
          address: string | null
          budget_cost: number | null
          budget_items: Json | null
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean | null
          contract_months: number | null
          created_at: string | null
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean | null
          hh_rates: Json | null
          id: string | null
          is_stock: boolean | null
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean | null
          name: string | null
          neighborhood: string | null
          night_shift: boolean | null
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number | null
          orders: Json | null
          quote_number: string | null
          rdo_general: boolean | null
          rental_enabled: boolean | null
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"] | null
          supervisor_id: string | null
          updated_at: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      backup_notif_deliveries_20261203: {
        Row: {
          attempts: number | null
          channel: string | null
          created_at: string | null
          error: string | null
          id: string | null
          locked_until: string | null
          notification_id: string | null
          sent_at: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          channel?: string | null
          created_at?: string | null
          error?: string | null
          id?: string | null
          locked_until?: string | null
          notification_id?: string | null
          sent_at?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          attempts?: number | null
          channel?: string | null
          created_at?: string | null
          error?: string | null
          id?: string | null
          locked_until?: string | null
          notification_id?: string | null
          sent_at?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      backup_saldo_entrada_20261203_entries: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_saldo_entrada_20261203_foremen: {
        Row: {
          created_at: string | null
          id: string | null
          user_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          user_id?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_saldo_entrada_20261203_items: {
        Row: {
          action: string | null
          category: string | null
          created_at: string | null
          description: string | null
          key: string | null
          notes: string | null
          order_number: string | null
          quote: string | null
          ref_month: string | null
          requester: string | null
          sheet_status: string | null
          source: string | null
          synced_order: string | null
          synced_value: number | null
          updated_at: string | null
          value: number | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          key?: string | null
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month?: string | null
          requester?: string | null
          sheet_status?: string | null
          source?: string | null
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string | null
          value?: number | null
          work_id?: string | null
        }
        Update: {
          action?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          key?: string | null
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month?: string | null
          requester?: string | null
          sheet_status?: string | null
          source?: string | null
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string | null
          value?: number | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_saldo_entrada_20261203_works: {
        Row: {
          active: boolean | null
          address: string | null
          budget_cost: number | null
          budget_items: Json | null
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean | null
          contract_months: number | null
          created_at: string | null
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean | null
          hh_rates: Json | null
          id: string | null
          is_stock: boolean | null
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean | null
          name: string | null
          neighborhood: string | null
          night_shift: boolean | null
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number | null
          orders: Json | null
          quote_number: string | null
          rdo_general: boolean | null
          rental_enabled: boolean | null
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"] | null
          supervisor_id: string | null
          updated_at: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          active?: boolean | null
          address?: string | null
          budget_cost?: number | null
          budget_items?: Json | null
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean | null
          contract_months?: number | null
          created_at?: string | null
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean | null
          hh_rates?: Json | null
          id?: string | null
          is_stock?: boolean | null
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean | null
          name?: string | null
          neighborhood?: string | null
          night_shift?: boolean | null
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number | null
          orders?: Json | null
          quote_number?: string | null
          rdo_general?: boolean | null
          rental_enabled?: boolean | null
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"] | null
          supervisor_id?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      backup_sp00066_20261204_entries: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_sp00066_20261204_lines: {
        Row: {
          amount: number | null
          cc_code: string | null
          cc_name: string | null
          directed_by: string | null
          effective_cc: string | null
          excluded_amount: number | null
          file_path: string | null
          id: string | null
          item_states: Json | null
          items: Json | null
          launched_amount: number | null
          pending_amount: number | null
          reason: string | null
          ref_month: string | null
          scheduled_amount: number | null
          status: string | null
          synced_at: string | null
          target_client_id: string | null
          target_work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          cc_code?: string | null
          cc_name?: string | null
          directed_by?: string | null
          effective_cc?: string | null
          excluded_amount?: number | null
          file_path?: string | null
          id?: string | null
          item_states?: Json | null
          items?: Json | null
          launched_amount?: number | null
          pending_amount?: number | null
          reason?: string | null
          ref_month?: string | null
          scheduled_amount?: number | null
          status?: string | null
          synced_at?: string | null
          target_client_id?: string | null
          target_work_id?: string | null
        }
        Update: {
          amount?: number | null
          cc_code?: string | null
          cc_name?: string | null
          directed_by?: string | null
          effective_cc?: string | null
          excluded_amount?: number | null
          file_path?: string | null
          id?: string | null
          item_states?: Json | null
          items?: Json | null
          launched_amount?: number | null
          pending_amount?: number | null
          reason?: string | null
          ref_month?: string | null
          scheduled_amount?: number | null
          status?: string | null
          synced_at?: string | null
          target_client_id?: string | null
          target_work_id?: string | null
        }
        Relationships: []
      }
      backup_work_entries_20261126: {
        Row: {
          amount: number | null
          category: string | null
          competence_month: string | null
          created_at: string | null
          description: string | null
          entry_date: string | null
          id: string | null
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean | null
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          amount?: number | null
          category?: string | null
          competence_month?: string | null
          created_at?: string | null
          description?: string | null
          entry_date?: string | null
          id?: string | null
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean | null
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: []
      }
      backup_works_orders_20261110: {
        Row: {
          id: string | null
          orders: Json | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          orders?: Json | null
        }
        Update: {
          id?: string | null
          orders?: Json | null
        }
        Relationships: []
      }
      billing_client_equivalences: {
        Row: {
          client_id: string
          source_key: string
          source_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          source_key: string
          source_name: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          source_key?: string
          source_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_client_equivalences_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_sync_history: {
        Row: {
          action: string
          happened_at: string
          id: string
          note_id: string | null
          run_id: string | null
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          happened_at?: string
          id?: string
          note_id?: string | null
          run_id?: string | null
          snapshot: NonNullable<Json>
        }
        Update: {
          action?: string
          happened_at?: string
          id?: string
          note_id?: string | null
          run_id?: string | null
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "billing_sync_history_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "billing_sync_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_sync_history_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "billing_sync_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_sync_notes: {
        Row: {
          amount: number
          cancelled: boolean
          cancelled_at: string | null
          client_name: string
          decision: NonNullable<Json>
          difference_cents: number | null
          entry_id: string | null
          expected_cents: number | null
          id: string
          invoice_number: string
          issued_at: string
          last_attempt_at: string
          method: string | null
          order_number: string | null
          original: NonNullable<Json>
          quote_number: string | null
          reason: string | null
          run_id: string | null
          source_key: string
          status: string
          tolerance_cents: number
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancelled?: boolean
          cancelled_at?: string | null
          client_name: string
          decision?: NonNullable<Json>
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string
          invoice_number: string
          issued_at: string
          last_attempt_at?: string
          method?: string | null
          order_number?: string | null
          original: NonNullable<Json>
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key: string
          status?: string
          tolerance_cents?: number
          work_id?: string | null
        }
        Update: {
          amount?: number
          cancelled?: boolean
          cancelled_at?: string | null
          client_name?: string
          decision?: NonNullable<Json>
          difference_cents?: number | null
          entry_id?: string | null
          expected_cents?: number | null
          id?: string
          invoice_number?: string
          issued_at?: string
          last_attempt_at?: string
          method?: string | null
          order_number?: string | null
          original?: NonNullable<Json>
          quote_number?: string | null
          reason?: string | null
          run_id?: string | null
          source_key?: string
          status?: string
          tolerance_cents?: number
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_sync_notes_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "billing_sync_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_sync_notes_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_sync_runs: {
        Row: {
          analyzed: number
          cancelled: number
          category: string
          error_message: string | null
          errors: number
          file_path: string | null
          finished_at: string | null
          id: string
          ignored: number
          inserted: number
          pending: number
          ref_month: string | null
          source: string
          started_at: string
          status: string
          trigger_kind: string
          updated: number
        }
        ComputedFields: never
        Insert: {
          analyzed?: number
          cancelled?: number
          category?: string
          error_message?: string | null
          errors?: number
          file_path?: string | null
          finished_at?: string | null
          id?: string
          ignored?: number
          inserted?: number
          pending?: number
          ref_month?: string | null
          source?: string
          started_at?: string
          status?: string
          trigger_kind?: string
          updated?: number
        }
        Update: {
          analyzed?: number
          cancelled?: number
          category?: string
          error_message?: string | null
          errors?: number
          file_path?: string | null
          finished_at?: string | null
          id?: string
          ignored?: number
          inserted?: number
          pending?: number
          ref_month?: string | null
          source?: string
          started_at?: string
          status?: string
          trigger_kind?: string
          updated?: number
        }
        Relationships: []
      }
      billing_sync_settings: {
        Row: {
          id: boolean
          tolerance_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          tolerance_cents?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          tolerance_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      candidate_function_map: {
        Row: {
          family: string | null
          raw: string
        }
        ComputedFields: never
        Insert: {
          family?: string | null
          raw: string
        }
        Update: {
          family?: string | null
          raw?: string
        }
        Relationships: []
      }
      candidate_sync_files: {
        Row: {
          ai_raw: Json | null
          attempt_date: string | null
          attempts: number
          candidate_id: string | null
          drive_item_id: string
          last_error: string | null
          name: string
          status: string
          suggested_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_raw?: Json | null
          attempt_date?: string | null
          attempts?: number
          candidate_id?: string | null
          drive_item_id: string
          last_error?: string | null
          name: string
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Update: {
          ai_raw?: Json | null
          attempt_date?: string | null
          attempts?: number
          candidate_id?: string | null
          drive_item_id?: string
          last_error?: string | null
          name?: string
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_sync_files_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_sync_runs: {
        Row: {
          created: number
          errors: NonNullable<Json>
          finished_at: string | null
          id: string
          linked: number
          pending: number
          processed: number
          renamed: number
          started_at: string
        }
        ComputedFields: never
        Insert: {
          created?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          linked?: number
          pending?: number
          processed?: number
          renamed?: number
          started_at?: string
        }
        Update: {
          created?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          linked?: number
          pending?: number
          processed?: number
          renamed?: number
          started_at?: string
        }
        Relationships: []
      }
      candidate_sync_state: {
        Row: {
          id: boolean
          lease_token: string | null
          lease_until: string | null
          paused_reason: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          paused_reason?: string | null
        }
        Update: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          paused_reason?: string | null
        }
        Relationships: []
      }
      candidates: {
        Row: {
          aba: string | null
          ai: Json | null
          ai_raw: Json | null
          cidade: string | null
          collaborator_id: string | null
          contato_principal: string | null
          contato_secundario: string | null
          created_at: string
          data_cadastro: string | null
          data_entrevista: string | null
          data_nascimento: string | null
          data_recebimento: string | null
          drive_item_id: string | null
          email: string | null
          familia_primaria: string | null
          familia_secundaria: string | null
          familias: NonNullable<Json>
          file_name: string | null
          file_url: string | null
          funcao_primaria: string | null
          funcao_secundaria: string | null
          hiring_request_id: string | null
          id: string
          idade: number | null
          nome: string
          nome_norm: string
          observacao: string | null
          origem: string
          phones: string[]
          sexo: string | null
          status: string
          suggested_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aba?: string | null
          ai?: Json | null
          ai_raw?: Json | null
          cidade?: string | null
          collaborator_id?: string | null
          contato_principal?: string | null
          contato_secundario?: string | null
          created_at?: string
          data_cadastro?: string | null
          data_entrevista?: string | null
          data_nascimento?: string | null
          data_recebimento?: string | null
          drive_item_id?: string | null
          email?: string | null
          familia_primaria?: string | null
          familia_secundaria?: string | null
          familias?: NonNullable<Json>
          file_name?: string | null
          file_url?: string | null
          funcao_primaria?: string | null
          funcao_secundaria?: string | null
          hiring_request_id?: string | null
          id?: string
          idade?: number | null
          nome: string
          nome_norm?: string
          observacao?: string | null
          origem?: string
          phones?: string[]
          sexo?: string | null
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Update: {
          aba?: string | null
          ai?: Json | null
          ai_raw?: Json | null
          cidade?: string | null
          collaborator_id?: string | null
          contato_principal?: string | null
          contato_secundario?: string | null
          created_at?: string
          data_cadastro?: string | null
          data_entrevista?: string | null
          data_nascimento?: string | null
          data_recebimento?: string | null
          drive_item_id?: string | null
          email?: string | null
          familia_primaria?: string | null
          familia_secundaria?: string | null
          familias?: NonNullable<Json>
          file_name?: string | null
          file_url?: string | null
          funcao_primaria?: string | null
          funcao_secundaria?: string | null
          hiring_request_id?: string | null
          id?: string
          idade?: number | null
          nome?: string
          nome_norm?: string
          observacao?: string | null
          origem?: string
          phones?: string[]
          sexo?: string | null
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidates_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidates_hiring_request_id_fkey"
            columns: ["hiring_request_id"]
            isOneToOne: false
            referencedRelation: "hiring_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      cid_codes: {
        Row: {
          code: string
          description: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description: string
        }
        Update: {
          code?: string
          description?: string
        }
        Relationships: []
      }
      city_distances: {
        Row: {
          city_a: string
          city_b: string
          created_at: string
          id: string
          km: number
        }
        ComputedFields: never
        Insert: {
          city_a: string
          city_b: string
          created_at?: string
          id?: string
          km: number
        }
        Update: {
          city_a?: string
          city_b?: string
          created_at?: string
          id?: string
          km?: number
        }
        Relationships: []
      }
      city_holiday_catalog: {
        Row: {
          auto: boolean
          city: string
          created_at: string
          day: number | null
          easter_offset: number | null
          from_year: number | null
          id: string
          month: number | null
          name: string
        }
        ComputedFields: never
        Insert: {
          auto?: boolean
          city: string
          created_at?: string
          day?: number | null
          easter_offset?: number | null
          from_year?: number | null
          id?: string
          month?: number | null
          name: string
        }
        Update: {
          auto?: boolean
          city?: string
          created_at?: string
          day?: number | null
          easter_offset?: number | null
          from_year?: number | null
          id?: string
          month?: number | null
          name?: string
        }
        Relationships: []
      }
      client_holidays: {
        Row: {
          client_id: string
          created_at: string
          date: string
          is_holiday: boolean
          moved_from: string | null
          name: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          date: string
          is_holiday?: boolean
          moved_from?: string | null
          name?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          date?: string
          is_holiday?: boolean
          moved_from?: string | null
          name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_holidays_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_integrations: {
        Row: {
          client_id: string
          collaborator_id: string
          created_at: string
          documentation: boolean
          expires_at: string | null
          id: string
          integration_date: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          created_at?: string
          documentation?: boolean
          expires_at?: string | null
          id?: string
          integration_date?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          created_at?: string
          documentation?: boolean
          expires_at?: string | null
          id?: string
          integration_date?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_integrations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_integrations_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      client_onboarding_docs: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          kind: string
          label: string | null
          onboarding_id: string
          training_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          kind: string
          label?: string | null
          onboarding_id: string
          training_id?: string | null
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          onboarding_id?: string
          training_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_onboarding_docs_onboarding_id_fkey"
            columns: ["onboarding_id"]
            isOneToOne: false
            referencedRelation: "client_onboardings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_onboarding_docs_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
        ]
      }
      client_onboardings: {
        Row: {
          client_id: string
          collaborator_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          id: string
          next_check_date: string | null
          notes: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          next_check_date?: string | null
          notes?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          next_check_date?: string | null
          notes?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_onboardings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_onboardings_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      client_required_trainings: {
        Row: {
          client_id: string
          created_at: string
          training_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          training_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          training_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_required_trainings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_required_trainings_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
        ]
      }
      client_team_demands: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          message: string
          start_date: string
          weekdays_only: boolean
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          message: string
          start_date: string
          weekdays_only?: boolean
          work_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          message?: string
          start_date?: string
          weekdays_only?: boolean
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_team_demands_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_team_demands_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          active: boolean
          address: string | null
          cc_alt_prefixes: string[]
          cc_prefix: string | null
          city: string | null
          commercial_responsible_id: string | null
          created_at: string
          distance_km: number | null
          epi_validity_months: number | null
          has_toll: boolean
          id: string
          image_origin: string | null
          image_path: string | null
          image_source: string | null
          image_source_kind: string | null
          lat: number | null
          lon: number | null
          manager_id: string | null
          name: string
          needs_company_transport: boolean
          needs_transport_voucher: boolean
          neighborhood: string | null
          notes: string | null
          number: string | null
          requires_integration: boolean
          state: string | null
          substitute_manager_id: string | null
          toll_amount: number
          trips_per_day: number
          updated_at: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          cc_alt_prefixes?: string[]
          cc_prefix?: string | null
          city?: string | null
          commercial_responsible_id?: string | null
          created_at?: string
          distance_km?: number | null
          epi_validity_months?: number | null
          has_toll?: boolean
          id?: string
          image_origin?: string | null
          image_path?: string | null
          image_source?: string | null
          image_source_kind?: string | null
          lat?: number | null
          lon?: number | null
          manager_id?: string | null
          name: string
          needs_company_transport?: boolean
          needs_transport_voucher?: boolean
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          requires_integration?: boolean
          state?: string | null
          substitute_manager_id?: string | null
          toll_amount?: number
          trips_per_day?: number
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          active?: boolean
          address?: string | null
          cc_alt_prefixes?: string[]
          cc_prefix?: string | null
          city?: string | null
          commercial_responsible_id?: string | null
          created_at?: string
          distance_km?: number | null
          epi_validity_months?: number | null
          has_toll?: boolean
          id?: string
          image_origin?: string | null
          image_path?: string | null
          image_source?: string | null
          image_source_kind?: string | null
          lat?: number | null
          lon?: number | null
          manager_id?: string | null
          name?: string
          needs_company_transport?: boolean
          needs_transport_voucher?: boolean
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          requires_integration?: boolean
          state?: string | null
          substitute_manager_id?: string | null
          toll_amount?: number
          trips_per_day?: number
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_commercial_responsible_id_fkey"
            columns: ["commercial_responsible_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_substitute_manager_id_fkey"
            columns: ["substitute_manager_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      closing_adjustments: {
        Row: {
          amount: number
          collaborator_id: string
          created_at: string
          created_by: string | null
          description: string | null
          entry_date: string
          id: string
          kind: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          collaborator_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          entry_date: string
          id?: string
          kind: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          collaborator_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          entry_date?: string
          id?: string
          kind?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "closing_adjustments_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      closing_foreman_priority: {
        Row: {
          collaborator_id: string
          created_at: string
          id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          id?: string
          sort_order?: number
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "closing_foreman_priority_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: true
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_changes: {
        Row: {
          changed_by: string | null
          collaborator_id: string
          created_at: string
          effective_date: string
          id: string
          kind: string
          new_position_id: string | null
          new_position_label: string | null
          new_salary: number | null
          note: string | null
          old_position_id: string | null
          old_position_label: string | null
          old_salary: number | null
          source: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          collaborator_id: string
          created_at?: string
          effective_date: string
          id?: string
          kind: string
          new_position_id?: string | null
          new_position_label?: string | null
          new_salary?: number | null
          note?: string | null
          old_position_id?: string | null
          old_position_label?: string | null
          old_salary?: number | null
          source?: string
        }
        Update: {
          changed_by?: string | null
          collaborator_id?: string
          created_at?: string
          effective_date?: string
          id?: string
          kind?: string
          new_position_id?: string | null
          new_position_label?: string | null
          new_salary?: number | null
          note?: string | null
          old_position_id?: string | null
          old_position_label?: string | null
          old_salary?: number | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_changes_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_changes_new_position_id_fkey"
            columns: ["new_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_changes_old_position_id_fkey"
            columns: ["old_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_client_no_vt: {
        Row: {
          client_id: string
          collaborator_id: string
          created_at: string
          from_date: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          created_at?: string
          from_date: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          created_at?: string
          from_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_client_no_vt_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_client_no_vt_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_rate_history: {
        Row: {
          collaborator_id: string
          created_at: string
          id: string
          salary: number
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          id?: string
          salary: number
          valid_until: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          id?: string
          salary?: number
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_rate_history_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_trainings: {
        Row: {
          collaborator_id: string
          completed_at: string
          created_at: string
          document_url: string | null
          expires_at: string | null
          id: string
          training_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          completed_at: string
          created_at?: string
          document_url?: string | null
          expires_at?: string | null
          id?: string
          training_id: string
          updated_at?: string
        }
        Update: {
          collaborator_id?: string
          completed_at?: string
          created_at?: string
          document_url?: string | null
          expires_at?: string | null
          id?: string
          training_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_trainings_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_trainings_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborators: {
        Row: {
          birth_date: string | null
          city: string | null
          contract_type: Database["public"]["Enums"]["contract_type"] | null
          cpf: string | null
          created_at: string
          department_id: string | null
          driver_license_category: string | null
          driver_license_expiry: string | null
          email: string | null
          experience_start: string | null
          experience_status: string | null
          full_name: string
          hire_date: string | null
          id: string
          is_driver: boolean
          no_overtime_premium: boolean
          notes: string | null
          notice_end: string | null
          notice_start: string | null
          phone: string | null
          photo_url: string | null
          position_id: string | null
          position_since: string | null
          registration_number: string
          rg: string | null
          salary: number | null
          sector_id: string | null
          shift_id: string | null
          social_name: string | null
          status: Database["public"]["Enums"]["collaborator_status"]
          supervisor_id: string | null
          termination_date: string | null
          travel_bonus_enabled: boolean
          updated_at: string
          vt_always_full: boolean
          vt_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          city?: string | null
          contract_type?: Database["public"]["Enums"]["contract_type"] | null
          cpf?: string | null
          created_at?: string
          department_id?: string | null
          driver_license_category?: string | null
          driver_license_expiry?: string | null
          email?: string | null
          experience_start?: string | null
          experience_status?: string | null
          full_name: string
          hire_date?: string | null
          id?: string
          is_driver?: boolean
          no_overtime_premium?: boolean
          notes?: string | null
          notice_end?: string | null
          notice_start?: string | null
          phone?: string | null
          photo_url?: string | null
          position_id?: string | null
          position_since?: string | null
          registration_number: string
          rg?: string | null
          salary?: number | null
          sector_id?: string | null
          shift_id?: string | null
          social_name?: string | null
          status?: Database["public"]["Enums"]["collaborator_status"]
          supervisor_id?: string | null
          termination_date?: string | null
          travel_bonus_enabled?: boolean
          updated_at?: string
          vt_always_full?: boolean
          vt_enabled?: boolean
        }
        Update: {
          birth_date?: string | null
          city?: string | null
          contract_type?: Database["public"]["Enums"]["contract_type"] | null
          cpf?: string | null
          created_at?: string
          department_id?: string | null
          driver_license_category?: string | null
          driver_license_expiry?: string | null
          email?: string | null
          experience_start?: string | null
          experience_status?: string | null
          full_name?: string
          hire_date?: string | null
          id?: string
          is_driver?: boolean
          no_overtime_premium?: boolean
          notes?: string | null
          notice_end?: string | null
          notice_start?: string | null
          phone?: string | null
          photo_url?: string | null
          position_id?: string | null
          position_since?: string | null
          registration_number?: string
          rg?: string | null
          salary?: number | null
          sector_id?: string | null
          shift_id?: string | null
          social_name?: string | null
          status?: Database["public"]["Enums"]["collaborator_status"]
          supervisor_id?: string | null
          termination_date?: string | null
          travel_bonus_enabled?: boolean
          updated_at?: string
          vt_always_full?: boolean
          vt_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "collaborators_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborators_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborators_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "sectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborators_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborators_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      conference_checks: {
        Row: {
          approved: boolean
          approved_at: string | null
          client_id: string
          created_at: string
          id: string
          item_id: string
          next_check_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          approved_at?: string | null
          client_id: string
          created_at?: string
          id?: string
          item_id: string
          next_check_date?: string | null
          updated_at?: string
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          client_id?: string
          created_at?: string
          id?: string
          item_id?: string
          next_check_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conference_checks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conference_checks_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "conference_items"
            referencedColumns: ["id"]
          },
        ]
      }
      conference_items: {
        Row: {
          appointment_id: string | null
          client_id: string | null
          collaborator_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          document_date: string
          id: string
          notes: string | null
          status: string
          training_id: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          client_id?: string | null
          collaborator_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          document_date: string
          id?: string
          notes?: string | null
          status?: string
          training_id?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          client_id?: string | null
          collaborator_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          document_date?: string
          id?: string
          notes?: string | null
          status?: string
          training_id?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conference_items_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conference_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conference_items_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conference_items_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_allocations: {
        Row: {
          collaborator_id: string
          confirmation_status: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          driver: boolean
          has_pending_requirement: boolean
          id: string
          notes: string | null
          overnight: boolean
          position_id: string | null
          schedule_id: string
          service_assigned: boolean
          sort_order: number
          source: Database["public"]["Enums"]["allocation_source"]
          travel_bonus_override: boolean | null
          updated_at: string
          vehicle_id: string | null
          vt_override: boolean | null
          work_id: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          confirmation_status?: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          driver?: boolean
          has_pending_requirement?: boolean
          id?: string
          notes?: string | null
          overnight?: boolean
          position_id?: string | null
          schedule_id: string
          service_assigned?: boolean
          sort_order?: number
          source?: Database["public"]["Enums"]["allocation_source"]
          travel_bonus_override?: boolean | null
          updated_at?: string
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id: string
        }
        Update: {
          collaborator_id?: string
          confirmation_status?: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          driver?: boolean
          has_pending_requirement?: boolean
          id?: string
          notes?: string | null
          overnight?: boolean
          position_id?: string | null
          schedule_id?: string
          service_assigned?: boolean
          sort_order?: number
          source?: Database["public"]["Enums"]["allocation_source"]
          travel_bonus_override?: boolean | null
          updated_at?: string
          vehicle_id?: string | null
          vt_override?: boolean | null
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_allocations_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_schedules: {
        Row: {
          copied_from_schedule_id: string | null
          created_at: string
          created_by: string | null
          finalized_at: string | null
          id: string
          schedule_date: string
          status: Database["public"]["Enums"]["schedule_status"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          copied_from_schedule_id?: string | null
          created_at?: string
          created_by?: string | null
          finalized_at?: string | null
          id?: string
          schedule_date: string
          status?: Database["public"]["Enums"]["schedule_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          copied_from_schedule_id?: string | null
          created_at?: string
          created_by?: string | null
          finalized_at?: string | null
          id?: string
          schedule_date?: string
          status?: Database["public"]["Enums"]["schedule_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_schedules_copied_from_schedule_id_fkey"
            columns: ["copied_from_schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_status_entries: {
        Row: {
          box_key: string
          collaborator_id: string
          created_at: string
          id: string
          notes: string | null
          schedule_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          box_key: string
          collaborator_id: string
          created_at?: string
          id?: string
          notes?: string | null
          schedule_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          box_key?: string
          collaborator_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          schedule_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_status_entries_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_status_entries_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      days_off: {
        Row: {
          collaborator_id: string
          created_at: string
          date: string
          end_date: string | null
          id: string
          notes: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          date: string
          end_date?: string | null
          id?: string
          notes?: string | null
          reason?: string | null
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          date?: string
          end_date?: string | null
          id?: string
          notes?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "days_off_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      driver_bonus_rules: {
        Row: {
          active: boolean
          amount: number
          calculation_type: string
          created_at: string
          id: string
          maximum_distance: number | null
          minimum_distance: number
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          calculation_type?: string
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          calculation_type?: string
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      epi_consents: {
        Row: {
          collaborator_id: string
          created_at: string
          doc_canonical: string
          doc_hash: string
          evidence: NonNullable<Json>
          face_descriptor: number[]
          face_ref_distance: number | null
          geo: Json | null
          id: string
          ip: string | null
          liveness: Json | null
          mode: string
          operator_id: string | null
          revoked_at: string | null
          revoked_by: string | null
          revoked_reason: string | null
          signed_at: string
          term_text: string
          tsa: Json | null
          user_agent: string | null
          verify_code: string
          version: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          doc_canonical: string
          doc_hash: string
          evidence: NonNullable<Json>
          face_descriptor: number[]
          face_ref_distance?: number | null
          geo?: Json | null
          id?: string
          ip?: string | null
          liveness?: Json | null
          mode: string
          operator_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          signed_at?: string
          term_text: string
          tsa?: Json | null
          user_agent?: string | null
          verify_code: string
          version: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          doc_canonical?: string
          doc_hash?: string
          evidence?: NonNullable<Json>
          face_descriptor?: number[]
          face_ref_distance?: number | null
          geo?: Json | null
          id?: string
          ip?: string | null
          liveness?: Json | null
          mode?: string
          operator_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          signed_at?: string
          term_text?: string
          tsa?: Json | null
          user_agent?: string | null
          verify_code?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_consents_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_deliveries: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_id: string
          collaborator_id: string
          consent_id: string | null
          created_at: string
          doc_canonical: string | null
          doc_hash: string | null
          evidence: Json | null
          face_distance: number | null
          geo: Json | null
          id: string
          ip: string | null
          kind: string
          liveness: Json | null
          mode: string
          notes: string | null
          number: string
          operator_id: string
          reason: string
          sign_token_hash: string | null
          signed_at: string | null
          status: string
          token_expires_at: string | null
          tsa: Json | null
          user_agent: string | null
          verify_code: string | null
          warehouse_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id: string
          collaborator_id: string
          consent_id?: string | null
          created_at?: string
          doc_canonical?: string | null
          doc_hash?: string | null
          evidence?: Json | null
          face_distance?: number | null
          geo?: Json | null
          id?: string
          ip?: string | null
          kind?: string
          liveness?: Json | null
          mode: string
          notes?: string | null
          number?: string
          operator_id: string
          reason: string
          sign_token_hash?: string | null
          signed_at?: string | null
          status?: string
          token_expires_at?: string | null
          tsa?: Json | null
          user_agent?: string | null
          verify_code?: string | null
          warehouse_id?: string | null
          work_id?: string | null
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string
          collaborator_id?: string
          consent_id?: string | null
          created_at?: string
          doc_canonical?: string | null
          doc_hash?: string | null
          evidence?: Json | null
          face_distance?: number | null
          geo?: Json | null
          id?: string
          ip?: string | null
          kind?: string
          liveness?: Json | null
          mode?: string
          notes?: string | null
          number?: string
          operator_id?: string
          reason?: string
          sign_token_hash?: string | null
          signed_at?: string | null
          status?: string
          token_expires_at?: string | null
          tsa?: Json | null
          user_agent?: string | null
          verify_code?: string | null
          warehouse_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_deliveries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_deliveries_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_deliveries_consent_id_fkey"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "epi_consents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_deliveries_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "alm_warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_deliveries_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_delivery_items: {
        Row: {
          ca_number: string | null
          ca_valid_until: string | null
          delivery_id: string
          id: string
          item_id: string | null
          name: string
          next_replacement: string | null
          quantity: number
          replace_days: number | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          ca_number?: string | null
          ca_valid_until?: string | null
          delivery_id: string
          id?: string
          item_id?: string | null
          name: string
          next_replacement?: string | null
          quantity: number
          replace_days?: number | null
          unit: string
        }
        Update: {
          ca_number?: string | null
          ca_valid_until?: string | null
          delivery_id?: string
          id?: string
          item_id?: string | null
          name?: string
          next_replacement?: string | null
          quantity?: number
          replace_days?: number | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_delivery_items_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "epi_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_delivery_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "alm_items"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_events: {
        Row: {
          action: string
          actor_id: string | null
          at: string
          consent_id: string | null
          data: Json | null
          delivery_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          at?: string
          consent_id?: string | null
          data?: Json | null
          delivery_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          at?: string
          consent_id?: string | null
          data?: Json | null
          delivery_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_events_consent_id_fkey"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "epi_consents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "epi_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_sheets: {
        Row: {
          archived: boolean
          collaborator_id: string
          created_at: string
          delivered_at: string | null
          expires_at: string | null
          id: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          collaborator_id: string
          created_at?: string
          delivered_at?: string | null
          expires_at?: string | null
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          archived?: boolean
          collaborator_id?: string
          created_at?: string
          delivered_at?: string | null
          expires_at?: string | null
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_sheets_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: true
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_backfill: {
        Row: {
          amount: number
          category: string
          client_id: string | null
          client_name: string
          created_at: string
          id: number
          source: string | null
          ym: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          client_id?: string | null
          client_name: string
          created_at?: string
          id?: number
          source?: string | null
          ym: string
        }
        Update: {
          amount?: number
          category?: string
          client_id?: string | null
          client_name?: string
          created_at?: string
          id?: number
          source?: string | null
          ym?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_backfill_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_dash_cache: {
        Row: {
          computed_at: string
          data: NonNullable<Json>
          key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          data: NonNullable<Json>
          key: string
          user_id?: string
        }
        Update: {
          computed_at?: string
          data?: NonNullable<Json>
          key?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_history: {
        Row: {
          andaimes: number
          client: string
          fat: number
          ferr: number
          id: number
          mat: number
          mo: number
          obra: string | null
          pedido: string | null
          sheet_client: string | null
          transp: number
          ym: string
        }
        ComputedFields: never
        Insert: {
          andaimes?: number
          client: string
          fat?: number
          ferr?: number
          id?: number
          mat?: number
          mo?: number
          obra?: string | null
          pedido?: string | null
          sheet_client?: string | null
          transp?: number
          ym: string
        }
        Update: {
          andaimes?: number
          client?: string
          fat?: number
          ferr?: number
          id?: number
          mat?: number
          mo?: number
          obra?: string | null
          pedido?: string | null
          sheet_client?: string | null
          transp?: number
          ym?: string
        }
        Relationships: []
      }
      fleet_budget_cache: {
        Row: {
          computed_at: string
          computed_by: string | null
          value: number
          ym: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          computed_by?: string | null
          value: number
          ym: string
        }
        Update: {
          computed_at?: string
          computed_by?: string | null
          value?: number
          ym?: string
        }
        Relationships: []
      }
      fleet_expense_files: {
        Row: {
          file_path: string
          rows: number
          source: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          file_path: string
          rows?: number
          source: string
          synced_at?: string
        }
        Update: {
          file_path?: string
          rows?: number
          source?: string
          synced_at?: string
        }
        Relationships: []
      }
      fleet_expenses: {
        Row: {
          amount: number
          created_at: string
          description: string | null
          document: string | null
          expense_date: string
          file_path: string
          id: string
          plate: string
          source: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          description?: string | null
          document?: string | null
          expense_date: string
          file_path: string
          id?: string
          plate: string
          source: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string | null
          document?: string | null
          expense_date?: string
          file_path?: string
          id?: string
          plate?: string
          source?: string
        }
        Relationships: []
      }
      fleet_fuel_notes: {
        Row: {
          access_key: string
          allocation: Json | null
          approval_notes: string | null
          approved_at: string | null
          approved_by: string | null
          cc_fix: string | null
          cc_label_fix: string | null
          cc_split: Json | null
          driver: string | null
          driver_fix: string | null
          fuel: string | null
          id: string
          info: string | null
          issued_at: string | null
          issued_on_fix: string | null
          issuer: string | null
          item_account_fix: string | null
          item_no: number
          km: number | null
          km_fix: number | null
          nf_number: string | null
          note_file: string | null
          note_match: string | null
          notes: string | null
          plate: string | null
          plate_fix: string | null
          quantity: number | null
          ref_month: string
          synced_at: string
          total: number | null
          unit_price: number | null
          xml_file: string
        }
        ComputedFields: never
        Insert: {
          access_key: string
          allocation?: Json | null
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cc_fix?: string | null
          cc_label_fix?: string | null
          cc_split?: Json | null
          driver?: string | null
          driver_fix?: string | null
          fuel?: string | null
          id?: string
          info?: string | null
          issued_at?: string | null
          issued_on_fix?: string | null
          issuer?: string | null
          item_account_fix?: string | null
          item_no?: number
          km?: number | null
          km_fix?: number | null
          nf_number?: string | null
          note_file?: string | null
          note_match?: string | null
          notes?: string | null
          plate?: string | null
          plate_fix?: string | null
          quantity?: number | null
          ref_month: string
          synced_at?: string
          total?: number | null
          unit_price?: number | null
          xml_file: string
        }
        Update: {
          access_key?: string
          allocation?: Json | null
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cc_fix?: string | null
          cc_label_fix?: string | null
          cc_split?: Json | null
          driver?: string | null
          driver_fix?: string | null
          fuel?: string | null
          id?: string
          info?: string | null
          issued_at?: string | null
          issued_on_fix?: string | null
          issuer?: string | null
          item_account_fix?: string | null
          item_no?: number
          km?: number | null
          km_fix?: number | null
          nf_number?: string | null
          note_file?: string | null
          note_match?: string | null
          notes?: string | null
          plate?: string | null
          plate_fix?: string | null
          quantity?: number | null
          ref_month?: string
          synced_at?: string
          total?: number | null
          unit_price?: number | null
          xml_file?: string
        }
        Relationships: []
      }
      fleet_invoices: {
        Row: {
          coupon_keys: NonNullable<Json>
          due_on: string | null
          file_name: string
          id: string
          issued_on: string | null
          item_id: string | null
          number: string | null
          paid: boolean
          paid_at: string | null
          paid_by: string | null
          period_from: string | null
          period_to: string | null
          synced_at: string
          total: number | null
        }
        ComputedFields: never
        Insert: {
          coupon_keys?: NonNullable<Json>
          due_on?: string | null
          file_name: string
          id?: string
          issued_on?: string | null
          item_id?: string | null
          number?: string | null
          paid?: boolean
          paid_at?: string | null
          paid_by?: string | null
          period_from?: string | null
          period_to?: string | null
          synced_at?: string
          total?: number | null
        }
        Update: {
          coupon_keys?: NonNullable<Json>
          due_on?: string | null
          file_name?: string
          id?: string
          issued_on?: string | null
          item_id?: string | null
          number?: string | null
          paid?: boolean
          paid_at?: string | null
          paid_by?: string | null
          period_from?: string | null
          period_to?: string | null
          synced_at?: string
          total?: number | null
        }
        Relationships: []
      }
      fleet_item_accounts: {
        Row: {
          cc_code: string
          description: string | null
          id: string
          item_account: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cc_code: string
          description?: string | null
          id?: string
          item_account: string
          updated_at?: string
        }
        Update: {
          cc_code?: string
          description?: string | null
          id?: string
          item_account?: string
          updated_at?: string
        }
        Relationships: []
      }
      fleet_note_docs: {
        Row: {
          file_name: string
          item_id: string | null
          read_at: string | null
          read_error: string | null
          read_key: string | null
          read_nf: string | null
          read_plate: string | null
          read_total: number | null
          ref_month: string
        }
        ComputedFields: never
        Insert: {
          file_name: string
          item_id?: string | null
          read_at?: string | null
          read_error?: string | null
          read_key?: string | null
          read_nf?: string | null
          read_plate?: string | null
          read_total?: number | null
          ref_month: string
        }
        Update: {
          file_name?: string
          item_id?: string | null
          read_at?: string | null
          read_error?: string | null
          read_key?: string | null
          read_nf?: string | null
          read_plate?: string | null
          read_total?: number | null
          ref_month?: string
        }
        Relationships: []
      }
      fleet_release_drivers: {
        Row: {
          active: boolean
          collaborator_id: string | null
          created_at: string
          id: string
          name: string | null
          released_at: string | null
          removed_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          collaborator_id?: string | null
          created_at?: string
          id?: string
          name?: string | null
          released_at?: string | null
          removed_at?: string | null
        }
        Update: {
          active?: boolean
          collaborator_id?: string | null
          created_at?: string
          id?: string
          name?: string | null
          released_at?: string | null
          removed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fleet_release_drivers_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_release_vehicles: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label: string | null
          plate: string | null
          released_at: string | null
          removed_at: string | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string | null
          plate?: string | null
          released_at?: string | null
          removed_at?: string | null
          vehicle_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string | null
          plate?: string | null
          released_at?: string | null
          removed_at?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fleet_release_vehicles_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      fleet_settings: {
        Row: {
          key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: []
      }
      foreman_works: {
        Row: {
          created_at: string
          id: string
          user_id: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
          work_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "foreman_works_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_email_config_history: {
        Row: {
          active: boolean | null
          cc_emails: string[] | null
          changed_at: string
          changed_by: string | null
          client_id: string
          id: string
          notes: string | null
          to_emails: string[] | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          cc_emails?: string[] | null
          changed_at?: string
          changed_by?: string | null
          client_id: string
          id?: string
          notes?: string | null
          to_emails?: string[] | null
        }
        Update: {
          active?: boolean | null
          cc_emails?: string[] | null
          changed_at?: string
          changed_by?: string | null
          client_id?: string
          id?: string
          notes?: string | null
          to_emails?: string[] | null
        }
        Relationships: []
      }
      hiring_email_configs: {
        Row: {
          active: boolean
          cc_emails: string[]
          client_id: string
          notes: string | null
          to_emails: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cc_emails?: string[]
          client_id: string
          notes?: string | null
          to_emails?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          cc_emails?: string[]
          client_id?: string
          notes?: string | null
          to_emails?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hiring_email_configs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_email_log: {
        Row: {
          cc_emails: string[]
          created_at: string
          error: string | null
          event: string
          event_id: string | null
          id: string
          request_id: string
          result: string
          to_emails: string[]
        }
        ComputedFields: never
        Insert: {
          cc_emails?: string[]
          created_at?: string
          error?: string | null
          event: string
          event_id?: string | null
          id?: string
          request_id: string
          result: string
          to_emails?: string[]
        }
        Update: {
          cc_emails?: string[]
          created_at?: string
          error?: string | null
          event?: string
          event_id?: string | null
          id?: string
          request_id?: string
          result?: string
          to_emails?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "hiring_email_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "hiring_request_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hiring_email_log_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "hiring_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_request_events: {
        Row: {
          created_at: string
          event: string
          filled: number | null
          id: string
          new_status: string | null
          note: string | null
          old_status: string | null
          request_id: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          filled?: number | null
          id?: string
          new_status?: string | null
          note?: string | null
          old_status?: string | null
          request_id: string
          user_id?: string
          user_name?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          filled?: number | null
          id?: string
          new_status?: string | null
          note?: string | null
          old_status?: string | null
          request_id?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hiring_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "hiring_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_requests: {
        Row: {
          client_id: string
          collaborator_id: string | null
          created_at: string
          desired_date: string | null
          filled: number
          id: string
          notes: string | null
          number: number
          position_id: string | null
          position_name: string
          priority: string
          quantity: number
          reason: string
          requester_id: string
          requester_name: string | null
          rh_owner_id: string | null
          rh_owner_name: string | null
          status: string
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id?: string | null
          created_at?: string
          desired_date?: string | null
          filled?: number
          id?: string
          notes?: string | null
          number?: never
          position_id?: string | null
          position_name: string
          priority?: string
          quantity: number
          reason: string
          requester_id?: string
          requester_name?: string | null
          rh_owner_id?: string | null
          rh_owner_name?: string | null
          status?: string
          updated_at?: string
          work_id: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string | null
          created_at?: string
          desired_date?: string | null
          filled?: number
          id?: string
          notes?: string | null
          number?: never
          position_id?: string | null
          position_name?: string
          priority?: string
          quantity?: number
          reason?: string
          requester_id?: string
          requester_name?: string | null
          rh_owner_id?: string | null
          rh_owner_name?: string | null
          status?: string
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hiring_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hiring_requests_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hiring_requests_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hiring_requests_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      holiday_alert_decisions: {
        Row: {
          client_id: string
          created_at: string
          date: string
          decided_by: string | null
          decision: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          date: string
          decided_by?: string | null
          decision: string
        }
        Update: {
          client_id?: string
          created_at?: string
          date?: string
          decided_by?: string | null
          decision?: string
        }
        Relationships: [
          {
            foreignKeyName: "holiday_alert_decisions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      holiday_skips: {
        Row: {
          created_at: string
          date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
        }
        Update: {
          created_at?: string
          date?: string
        }
        Relationships: []
      }
      holidays: {
        Row: {
          city: string | null
          created_at: string
          date: string
          id: string
          kind: string
          moved_from: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string
          date: string
          id?: string
          kind?: string
          moved_from?: string | null
          name: string
        }
        Update: {
          city?: string | null
          created_at?: string
          date?: string
          id?: string
          kind?: string
          moved_from?: string | null
          name?: string
        }
        Relationships: []
      }
      industry_customers: {
        Row: {
          active: boolean
          address: string | null
          created_at: string
          created_by: string | null
          has_toll: boolean
          id: string
          km_one_way: number | null
          lat: number | null
          lon: number | null
          name: string
          toll_amount: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          created_at?: string
          created_by?: string | null
          has_toll?: boolean
          id?: string
          km_one_way?: number | null
          lat?: number | null
          lon?: number | null
          name: string
          toll_amount?: number | null
        }
        Update: {
          active?: boolean
          address?: string | null
          created_at?: string
          created_by?: string | null
          has_toll?: boolean
          id?: string
          km_one_way?: number | null
          lat?: number | null
          lon?: number | null
          name?: string
          toll_amount?: number | null
        }
        Relationships: []
      }
      industry_invoices: {
        Row: {
          amount: number
          client_name: string
          created_at: string
          id: string
          invoice_number: string
          issue: string | null
          issued_at: string
          items: NonNullable<Json>
          order_id: string | null
          order_number: string | null
          ref_month: string
          reversed_at: string | null
          source_file: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_name: string
          created_at?: string
          id?: string
          invoice_number: string
          issue?: string | null
          issued_at: string
          items?: NonNullable<Json>
          order_id?: string | null
          order_number?: string | null
          ref_month: string
          reversed_at?: string | null
          source_file?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          client_name?: string
          created_at?: string
          id?: string
          invoice_number?: string
          issue?: string | null
          issued_at?: string
          items?: NonNullable<Json>
          order_id?: string | null
          order_number?: string | null
          ref_month?: string
          reversed_at?: string | null
          source_file?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "industry_invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "industry_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      industry_orders: {
        Row: {
          aliases: string[]
          amount: number
          client_name: string
          created_at: string
          id: string
          issue: string | null
          lines: Json | null
          manual_work_id: string | null
          order_date: string | null
          order_number: string
          raw_material: number | null
          ref_month: string
          service_code: string | null
          source_file: string | null
          splits: Json | null
          status: string
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          amount?: number
          client_name: string
          created_at?: string
          id?: string
          issue?: string | null
          lines?: Json | null
          manual_work_id?: string | null
          order_date?: string | null
          order_number: string
          raw_material?: number | null
          ref_month: string
          service_code?: string | null
          source_file?: string | null
          splits?: Json | null
          status?: string
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          aliases?: string[]
          amount?: number
          client_name?: string
          created_at?: string
          id?: string
          issue?: string | null
          lines?: Json | null
          manual_work_id?: string | null
          order_date?: string | null
          order_number?: string
          raw_material?: number | null
          ref_month?: string
          service_code?: string | null
          source_file?: string | null
          splits?: Json | null
          status?: string
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "industry_orders_manual_work_id_fkey"
            columns: ["manual_work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "industry_orders_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_service_choices: {
        Row: {
          client_id: string
          collaborator_id: string
          schedule_date: string
          updated_at: string
          updated_by: string | null
          work_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          schedule_date: string
          updated_at?: string
          updated_by?: string | null
          work_id: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          schedule_date?: string
          updated_at?: string
          updated_by?: string | null
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_service_choices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_service_choices_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_service_choices_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      lodging_stays: {
        Row: {
          collaborator_id: string
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          lodging: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          lodging: string
          start_date?: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          lodging?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "lodging_stays_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      log_addresses: {
        Row: {
          active: boolean
          city: string
          client_id: string | null
          created_at: string
          id: string
          name: string
          needs_booking: boolean
          notes: string | null
          receive_from: string | null
          receive_to: string | null
          street: string | null
          uf: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          city: string
          client_id?: string | null
          created_at?: string
          id?: string
          name: string
          needs_booking?: boolean
          notes?: string | null
          receive_from?: string | null
          receive_to?: string | null
          street?: string | null
          uf?: string
        }
        Update: {
          active?: boolean
          city?: string
          client_id?: string | null
          created_at?: string
          id?: string
          name?: string
          needs_booking?: boolean
          notes?: string | null
          receive_from?: string | null
          receive_to?: string | null
          street?: string | null
          uf?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_addresses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      log_city_restrictions: {
        Row: {
          city: string
          created_at: string
          id: string
          notes: string | null
          plate_endings: string
          weekday: number
          windows: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          id?: string
          notes?: string | null
          plate_endings: string
          weekday: number
          windows: string
        }
        Update: {
          city?: string
          created_at?: string
          id?: string
          notes?: string | null
          plate_endings?: string
          weekday?: number
          windows?: string
        }
        Relationships: []
      }
      log_demand_items: {
        Row: {
          created_at: string
          demand_id: string
          description: string
          id: string
          length_m: number | null
          material_id: string | null
          qty: number
          unit_volume_m3: number | null
          unit_weight_kg: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          demand_id: string
          description: string
          id?: string
          length_m?: number | null
          material_id?: string | null
          qty?: number
          unit_volume_m3?: number | null
          unit_weight_kg?: number
        }
        Update: {
          created_at?: string
          demand_id?: string
          description?: string
          id?: string
          length_m?: number | null
          material_id?: string | null
          qty?: number
          unit_volume_m3?: number | null
          unit_weight_kg?: number
        }
        Relationships: [
          {
            foreignKeyName: "log_demand_items_demand_id_fkey"
            columns: ["demand_id"]
            isOneToOne: false
            referencedRelation: "log_demands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demand_items_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "log_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      log_demands: {
        Row: {
          carrier: string
          carrier_driver: string | null
          carrier_name: string | null
          carrier_phone: string | null
          carrier_plate: string | null
          client_id: string | null
          contact: string | null
          created_at: string
          departure_time: string | null
          dest_id: string | null
          driver_id: string | null
          due_date: string | null
          end_time: string | null
          id: string
          kind: string
          message_sent_at: string | null
          notes: string | null
          origin_id: string | null
          requested_by: string | null
          scheduled_date: string | null
          status: string
          title: string
          trips: number
          updated_at: string
          vehicle_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          carrier?: string
          carrier_driver?: string | null
          carrier_name?: string | null
          carrier_phone?: string | null
          carrier_plate?: string | null
          client_id?: string | null
          contact?: string | null
          created_at?: string
          departure_time?: string | null
          dest_id?: string | null
          driver_id?: string | null
          due_date?: string | null
          end_time?: string | null
          id?: string
          kind?: string
          message_sent_at?: string | null
          notes?: string | null
          origin_id?: string | null
          requested_by?: string | null
          scheduled_date?: string | null
          status?: string
          title: string
          trips?: number
          updated_at?: string
          vehicle_id?: string | null
          work_id?: string | null
        }
        Update: {
          carrier?: string
          carrier_driver?: string | null
          carrier_name?: string | null
          carrier_phone?: string | null
          carrier_plate?: string | null
          client_id?: string | null
          contact?: string | null
          created_at?: string
          departure_time?: string | null
          dest_id?: string | null
          driver_id?: string | null
          due_date?: string | null
          end_time?: string | null
          id?: string
          kind?: string
          message_sent_at?: string | null
          notes?: string | null
          origin_id?: string | null
          requested_by?: string | null
          scheduled_date?: string | null
          status?: string
          title?: string
          trips?: number
          updated_at?: string
          vehicle_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "log_demands_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demands_dest_id_fkey"
            columns: ["dest_id"]
            isOneToOne: false
            referencedRelation: "log_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demands_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demands_origin_id_fkey"
            columns: ["origin_id"]
            isOneToOne: false
            referencedRelation: "log_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demands_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_demands_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      log_materials: {
        Row: {
          active: boolean
          created_at: string
          id: string
          length_m: number | null
          name: string
          unit: string
          volume_m3: number | null
          weight_kg: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          length_m?: number | null
          name: string
          unit?: string
          volume_m3?: number | null
          weight_kg?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          length_m?: number | null
          name?: string
          unit?: string
          volume_m3?: number | null
          weight_kg?: number
        }
        Relationships: []
      }
      mars_sync_items: {
        Row: {
          action: string
          category: string | null
          created_at: string
          description: string
          key: string
          notes: string | null
          order_number: string | null
          quote: string | null
          ref_month: string
          requester: string | null
          sheet_status: string | null
          source: string
          synced_order: string | null
          synced_value: number | null
          updated_at: string
          value: number
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          category?: string | null
          created_at?: string
          description: string
          key: string
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month: string
          requester?: string | null
          sheet_status?: string | null
          source: string
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string
          value?: number
          work_id?: string | null
        }
        Update: {
          action?: string
          category?: string | null
          created_at?: string
          description?: string
          key?: string
          notes?: string | null
          order_number?: string | null
          quote?: string | null
          ref_month?: string
          requester?: string | null
          sheet_status?: string | null
          source?: string
          synced_order?: string | null
          synced_value?: number | null
          updated_at?: string
          value?: number
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mars_sync_items_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      medical_leave_sync_files: {
        Row: {
          ai_raw: Json | null
          attempt_date: string | null
          attempts: number
          drive_item_id: string
          folder: string
          last_error: string | null
          name: string
          needs_review: boolean
          status: string
          suggested_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_raw?: Json | null
          attempt_date?: string | null
          attempts?: number
          drive_item_id: string
          folder: string
          last_error?: string | null
          name: string
          needs_review?: boolean
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Update: {
          ai_raw?: Json | null
          attempt_date?: string | null
          attempts?: number
          drive_item_id?: string
          folder?: string
          last_error?: string | null
          name?: string
          needs_review?: boolean
          status?: string
          suggested_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      medical_leave_sync_runs: {
        Row: {
          created: number
          errors: NonNullable<Json>
          finished_at: string | null
          folder: string | null
          id: string
          pending: number
          processed: number
          renamed: number
          started_at: string
        }
        ComputedFields: never
        Insert: {
          created?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          folder?: string | null
          id?: string
          pending?: number
          processed?: number
          renamed?: number
          started_at?: string
        }
        Update: {
          created?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          folder?: string | null
          id?: string
          pending?: number
          processed?: number
          renamed?: number
          started_at?: string
        }
        Relationships: []
      }
      medical_leave_sync_state: {
        Row: {
          id: boolean
          lease_token: string | null
          lease_until: string | null
          paused_reason: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          paused_reason?: string | null
        }
        Update: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          paused_reason?: string | null
        }
        Relationships: []
      }
      medical_leaves: {
        Row: {
          ai_raw: Json | null
          cid: string | null
          cid_description: string | null
          collaborator_id: string
          created_at: string
          document_url: string | null
          drive_item_id: string | null
          end_date: string
          file_path: string | null
          id: string
          notes: string | null
          source: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          ai_raw?: Json | null
          cid?: string | null
          cid_description?: string | null
          collaborator_id: string
          created_at?: string
          document_url?: string | null
          drive_item_id?: string | null
          end_date: string
          file_path?: string | null
          id?: string
          notes?: string | null
          source?: string
          start_date: string
        }
        Update: {
          ai_raw?: Json | null
          cid?: string | null
          cid_description?: string | null
          collaborator_id?: string
          created_at?: string
          document_url?: string | null
          drive_item_id?: string | null
          end_date?: string
          file_path?: string | null
          id?: string
          notes?: string | null
          source?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "medical_leaves_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          error: string | null
          id: string
          locked_until: string | null
          notification_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          error?: string | null
          id?: string
          locked_until?: string | null
          notification_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          locked_until?: string | null
          notification_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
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
      notification_digests: {
        Row: {
          body: string | null
          created_at: string
          day: string
          error: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          day: string
          error?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          day?: string
          error?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_prefs: {
        Row: {
          digest_days: number[]
          digest_enabled: boolean
          digest_time: string
          email_enabled: boolean
          push_enabled: boolean
          updated_at: string
          user_id: string
          whatsapp_enabled: boolean
          whatsapp_phone: string | null
        }
        ComputedFields: never
        Insert: {
          digest_days?: number[]
          digest_enabled?: boolean
          digest_time?: string
          email_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id: string
          whatsapp_enabled?: boolean
          whatsapp_phone?: string | null
        }
        Update: {
          digest_days?: number[]
          digest_enabled?: boolean
          digest_time?: string
          email_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
          whatsapp_enabled?: boolean
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          advance_days: number
          id: number
          started_at: string
          updated_at: string
          updated_by: string | null
          urgent_days: number
        }
        ComputedFields: never
        Insert: {
          advance_days?: number
          id?: number
          started_at?: string
          updated_at?: string
          updated_by?: string | null
          urgent_days?: number
        }
        Update: {
          advance_days?: number
          id?: number
          started_at?: string
          updated_at?: string
          updated_by?: string | null
          urgent_days?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string
          entity_id: string | null
          entity_type: string | null
          id: string
          kind: string
          link: string | null
          module: string
          read_at: string | null
          ref: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind: string
          link?: string | null
          module: string
          read_at?: string | null
          ref?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind?: string
          link?: string | null
          module?: string
          read_at?: string | null
          ref?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      positions: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      prize_hours: {
        Row: {
          collaborator_id: string
          created_at: string
          created_by: string | null
          entry_date: string
          hourly_rate: number
          hours: number
          id: string
          multiplier: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          created_by?: string | null
          entry_date: string
          hourly_rate?: number
          hours: number
          id?: string
          multiplier?: number
          updated_at?: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          created_by?: string | null
          entry_date?: string
          hourly_rate?: number
          hours?: number
          id?: string
          multiplier?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prize_hours_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_alcadas: {
        Row: {
          alcada: string
          created_at: string
          created_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alcada: string
          created_at?: string
          created_by?: string | null
          user_id: string
        }
        Update: {
          alcada?: string
          created_at?: string
          created_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_alcadas_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_approvers: {
        Row: {
          approver_id: string | null
          created_at: string
          needs_approval: boolean
          requester_id: string
          self_approve: boolean
          substitute_id: string | null
        }
        ComputedFields: never
        Insert: {
          approver_id?: string | null
          created_at?: string
          needs_approval?: boolean
          requester_id: string
          self_approve?: boolean
          substitute_id?: string | null
        }
        Update: {
          approver_id?: string | null
          created_at?: string
          needs_approval?: boolean
          requester_id?: string
          self_approve?: boolean
          substitute_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_approvers_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "users_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_approvers_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: true
            referencedRelation: "users_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_approvers_substitute_id_fkey"
            columns: ["substitute_id"]
            isOneToOne: false
            referencedRelation: "users_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_asset_decisions: {
        Row: {
          category: string
          decided_amount: number
          decided_by: string | null
          id: string
          is_asset: boolean
          item_key: string
          mode: string
          monthly_amount: number | null
          months: number
          purchase_cc_id: string
          target_client_id: string | null
          target_work_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          decided_amount?: number
          decided_by?: string | null
          id?: string
          is_asset?: boolean
          item_key: string
          mode?: string
          monthly_amount?: number | null
          months?: number
          purchase_cc_id: string
          target_client_id?: string | null
          target_work_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          decided_amount?: number
          decided_by?: string | null
          id?: string
          is_asset?: boolean
          item_key?: string
          mode?: string
          monthly_amount?: number | null
          months?: number
          purchase_cc_id?: string
          target_client_id?: string | null
          target_work_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_asset_decisions_purchase_cc_id_fkey"
            columns: ["purchase_cc_id"]
            isOneToOne: false
            referencedRelation: "purchase_cc_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_asset_decisions_target_client_id_fkey"
            columns: ["target_client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_asset_decisions_target_work_id_fkey"
            columns: ["target_work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_cc_lines: {
        Row: {
          amount: number
          cc_code: string
          cc_name: string | null
          directed_by: string | null
          effective_cc: string | null
          excluded_amount: number
          file_path: string | null
          id: string
          item_states: NonNullable<Json>
          items: NonNullable<Json>
          launched_amount: number
          pending_amount: number
          reason: string | null
          ref_month: string
          scheduled_amount: number
          status: string
          synced_at: string
          target_client_id: string | null
          target_work_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          cc_code: string
          cc_name?: string | null
          directed_by?: string | null
          effective_cc?: string | null
          excluded_amount?: number
          file_path?: string | null
          id?: string
          item_states?: NonNullable<Json>
          items?: NonNullable<Json>
          launched_amount?: number
          pending_amount?: number
          reason?: string | null
          ref_month: string
          scheduled_amount?: number
          status?: string
          synced_at?: string
          target_client_id?: string | null
          target_work_id?: string | null
        }
        Update: {
          amount?: number
          cc_code?: string
          cc_name?: string | null
          directed_by?: string | null
          effective_cc?: string | null
          excluded_amount?: number
          file_path?: string | null
          id?: string
          item_states?: NonNullable<Json>
          items?: NonNullable<Json>
          launched_amount?: number
          pending_amount?: number
          reason?: string | null
          ref_month?: string
          scheduled_amount?: number
          status?: string
          synced_at?: string
          target_client_id?: string | null
          target_work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_cc_lines_target_client_id_fkey"
            columns: ["target_client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_cc_lines_target_work_id_fkey"
            columns: ["target_work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_cc_redirects: {
        Row: {
          active: boolean
          id: string
          source_cc: string
          target_cc: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          source_cc: string
          target_cc: string
        }
        Update: {
          active?: boolean
          id?: string
          source_cc?: string
          target_cc?: string
        }
        Relationships: []
      }
      purchase_exclusion_rules: {
        Row: {
          active: boolean
          id: string
          match_type: string
          reason: string
          value: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          match_type: string
          reason: string
          value: string
        }
        Update: {
          active?: boolean
          id?: string
          match_type?: string
          reason?: string
          value?: string
        }
        Relationships: []
      }
      purchase_quote_items: {
        Row: {
          conv_factor: number
          conv_type: string
          created_at: string
          description: string
          discarded: boolean
          id: string
          line_no: number
          quantity: number | null
          quote_id: string
          request_item_id: string | null
          total: number | null
          unit: string | null
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          conv_factor?: number
          conv_type?: string
          created_at?: string
          description: string
          discarded?: boolean
          id?: string
          line_no?: number
          quantity?: number | null
          quote_id: string
          request_item_id?: string | null
          total?: number | null
          unit?: string | null
          unit_price?: number | null
        }
        Update: {
          conv_factor?: number
          conv_type?: string
          created_at?: string
          description?: string
          discarded?: boolean
          id?: string
          line_no?: number
          quantity?: number | null
          quote_id?: string
          request_item_id?: string | null
          total?: number | null
          unit?: string | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "purchase_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quote_items_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_request_items"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_quotes: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_days: number | null
          file_name: string | null
          file_path: string
          freight: number | null
          id: string
          kind: string
          matched: boolean
          min_order: number | null
          payment_days: number | null
          payment_terms: string | null
          quote_date: string | null
          quote_number: string | null
          read_error: string | null
          read_status: string
          request_id: string
          source: string
          supplier: string | null
          supplier_doc: string | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          file_name?: string | null
          file_path: string
          freight?: number | null
          id?: string
          kind?: string
          matched?: boolean
          min_order?: number | null
          payment_days?: number | null
          payment_terms?: string | null
          quote_date?: string | null
          quote_number?: string | null
          read_error?: string | null
          read_status?: string
          request_id: string
          source?: string
          supplier?: string | null
          supplier_doc?: string | null
          total?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          file_name?: string | null
          file_path?: string
          freight?: number | null
          id?: string
          kind?: string
          matched?: boolean
          min_order?: number | null
          payment_days?: number | null
          payment_terms?: string | null
          quote_date?: string | null
          quote_number?: string | null
          read_error?: string | null
          read_status?: string
          request_id?: string
          source?: string
          supplier?: string | null
          supplier_doc?: string | null
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_quotes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_request_edits: {
        Row: {
          edited_at: string
          edited_by: string | null
          field: string
          id: string
          new_value: string | null
          old_value: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          edited_at?: string
          edited_by?: string | null
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          request_id: string
        }
        Update: {
          edited_at?: string
          edited_by?: string | null
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_request_edits_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_request_items: {
        Row: {
          budget: number | null
          cc_code: string | null
          created_at: string
          description: string
          fa_item_at: string | null
          fa_item_by: string | null
          fa_item_reason: string | null
          fa_prev_status: string | null
          id: string
          item_no: number
          link_url: string | null
          notes: string | null
          order_file_path: string | null
          order_number: string | null
          photo_path: string | null
          quantity: number
          quote_path: string | null
          rec_quote_item_id: string | null
          request_id: string
          status: string
          status_at: string | null
          totvs_flag: string | null
          totvs_flag_at: string | null
          totvs_issued_on: string | null
          totvs_item: string | null
          totvs_order_item: string | null
          totvs_product: string | null
          totvs_requester: string | null
          unit: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          cc_code?: string | null
          created_at?: string
          description: string
          fa_item_at?: string | null
          fa_item_by?: string | null
          fa_item_reason?: string | null
          fa_prev_status?: string | null
          id?: string
          item_no: number
          link_url?: string | null
          notes?: string | null
          order_file_path?: string | null
          order_number?: string | null
          photo_path?: string | null
          quantity: number
          quote_path?: string | null
          rec_quote_item_id?: string | null
          request_id: string
          status?: string
          status_at?: string | null
          totvs_flag?: string | null
          totvs_flag_at?: string | null
          totvs_issued_on?: string | null
          totvs_item?: string | null
          totvs_order_item?: string | null
          totvs_product?: string | null
          totvs_requester?: string | null
          unit: string
          work_id?: string | null
        }
        Update: {
          budget?: number | null
          cc_code?: string | null
          created_at?: string
          description?: string
          fa_item_at?: string | null
          fa_item_by?: string | null
          fa_item_reason?: string | null
          fa_prev_status?: string | null
          id?: string
          item_no?: number
          link_url?: string | null
          notes?: string | null
          order_file_path?: string | null
          order_number?: string | null
          photo_path?: string | null
          quantity?: number
          quote_path?: string | null
          rec_quote_item_id?: string | null
          request_id?: string
          status?: string
          status_at?: string | null
          totvs_flag?: string | null
          totvs_flag_at?: string | null
          totvs_issued_on?: string | null
          totvs_item?: string | null
          totvs_order_item?: string | null
          totvs_product?: string | null
          totvs_requester?: string | null
          unit?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_request_items_rec_quote_item_id_fkey"
            columns: ["rec_quote_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_quote_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_request_items_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_requests: {
        Row: {
          approved_at: string | null
          approver_collab_id: string | null
          approver_id: string | null
          approver_notes: string | null
          buyer_notes: string | null
          cancelled_at: string | null
          category: string | null
          cc_code: string | null
          client_id: string | null
          created_at: string
          decided_by: string | null
          delivery_kind: string
          delivery_place: string | null
          due_date: string | null
          fa_ack_at: string | null
          fa_ack_needed: boolean
          fa_budget: number | null
          fa_decided_at: string | null
          fa_decided_by: string | null
          fa_decision_notes: string | null
          fa_notes: string | null
          fa_over_items: boolean
          fa_partial_at: string | null
          fa_partial_by: string | null
          fa_partial_side: string | null
          fa_rule: string | null
          fa_sent_at: string | null
          fa_sent_by: string | null
          fa_snapshot: Json | null
          fa_state: string | null
          fa_total: number | null
          id: string
          justification: string | null
          nature: string | null
          notes: string | null
          number: string
          observer_ids: string[]
          photo_path: string | null
          priority: string | null
          quote_path: string | null
          rec_criteria: string[]
          request_date: string
          requester_id: string
          requester_name: string
          return_notes: string | null
          returned_by: string | null
          sent_at: string | null
          seq: number
          stage: string
          status: string
          status_at: string
          substitute_id: string | null
          system: string
          total_budget: number | null
          totvs_imported_at: string | null
          totvs_number: string | null
          totvs_waiting: boolean
          validator_open_at: string | null
          validator_open_by: string | null
          work_id: string | null
          purchase_can_edit: boolean | null
          purchase_can_see: boolean | null
          purchase_effective_approver: string | null
          purchase_fa_can_decide: boolean | null
          purchase_fa_is_gestor: boolean | null
          purchase_fa_oper_items: boolean | null
          purchase_fa_rule: string | null
          purchase_fa_side: string | null
          purchase_notif_desc: string | null
          purchase_validation_is_gestor: boolean | null
        }
        ComputedFields:
          | "purchase_can_edit"
          | "purchase_can_see"
          | "purchase_effective_approver"
          | "purchase_fa_can_decide"
          | "purchase_fa_is_gestor"
          | "purchase_fa_oper_items"
          | "purchase_fa_rule"
          | "purchase_fa_side"
          | "purchase_notif_desc"
          | "purchase_validation_is_gestor"
        Insert: {
          approved_at?: string | null
          approver_collab_id?: string | null
          approver_id?: string | null
          approver_notes?: string | null
          buyer_notes?: string | null
          cancelled_at?: string | null
          category?: string | null
          cc_code?: string | null
          client_id?: string | null
          created_at?: string
          decided_by?: string | null
          delivery_kind?: string
          delivery_place?: string | null
          due_date?: string | null
          fa_ack_at?: string | null
          fa_ack_needed?: boolean
          fa_budget?: number | null
          fa_decided_at?: string | null
          fa_decided_by?: string | null
          fa_decision_notes?: string | null
          fa_notes?: string | null
          fa_over_items?: boolean
          fa_partial_at?: string | null
          fa_partial_by?: string | null
          fa_partial_side?: string | null
          fa_rule?: string | null
          fa_sent_at?: string | null
          fa_sent_by?: string | null
          fa_snapshot?: Json | null
          fa_state?: string | null
          fa_total?: number | null
          id?: string
          justification?: string | null
          nature?: string | null
          notes?: string | null
          number: string
          observer_ids?: string[]
          photo_path?: string | null
          priority?: string | null
          quote_path?: string | null
          rec_criteria?: string[]
          request_date?: string
          requester_id?: string
          requester_name: string
          return_notes?: string | null
          returned_by?: string | null
          sent_at?: string | null
          seq: number
          stage?: string
          status?: string
          status_at?: string
          substitute_id?: string | null
          system: string
          total_budget?: number | null
          totvs_imported_at?: string | null
          totvs_number?: string | null
          totvs_waiting?: boolean
          validator_open_at?: string | null
          validator_open_by?: string | null
          work_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approver_collab_id?: string | null
          approver_id?: string | null
          approver_notes?: string | null
          buyer_notes?: string | null
          cancelled_at?: string | null
          category?: string | null
          cc_code?: string | null
          client_id?: string | null
          created_at?: string
          decided_by?: string | null
          delivery_kind?: string
          delivery_place?: string | null
          due_date?: string | null
          fa_ack_at?: string | null
          fa_ack_needed?: boolean
          fa_budget?: number | null
          fa_decided_at?: string | null
          fa_decided_by?: string | null
          fa_decision_notes?: string | null
          fa_notes?: string | null
          fa_over_items?: boolean
          fa_partial_at?: string | null
          fa_partial_by?: string | null
          fa_partial_side?: string | null
          fa_rule?: string | null
          fa_sent_at?: string | null
          fa_sent_by?: string | null
          fa_snapshot?: Json | null
          fa_state?: string | null
          fa_total?: number | null
          id?: string
          justification?: string | null
          nature?: string | null
          notes?: string | null
          number?: string
          observer_ids?: string[]
          photo_path?: string | null
          priority?: string | null
          quote_path?: string | null
          rec_criteria?: string[]
          request_date?: string
          requester_id?: string
          requester_name?: string
          return_notes?: string | null
          returned_by?: string | null
          sent_at?: string | null
          seq?: number
          stage?: string
          status?: string
          status_at?: string
          substitute_id?: string | null
          system?: string
          total_budget?: number | null
          totvs_imported_at?: string | null
          totvs_number?: string | null
          totvs_waiting?: boolean
          validator_open_at?: string | null
          validator_open_by?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_requests_approver_collab_id_fkey"
            columns: ["approver_collab_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requests_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_sc_seq: {
        Row: {
          last_number: number
          requester_key: string
        }
        ComputedFields: never
        Insert: {
          last_number?: number
          requester_key: string
        }
        Update: {
          last_number?: number
          requester_key?: string
        }
        Relationships: []
      }
      purchase_schedules: {
        Row: {
          events: NonNullable<Json>
          exceptions: NonNullable<Json>
          message: string | null
          month: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          events?: NonNullable<Json>
          exceptions?: NonNullable<Json>
          message?: string | null
          month: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          events?: NonNullable<Json>
          exceptions?: NonNullable<Json>
          message?: string | null
          month?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      purchase_sync_files: {
        Row: {
          debug: Json | null
          etag: string | null
          file_path: string
          message: string | null
          ok: boolean
          size: number | null
          synced_at: string
          ym: string
        }
        ComputedFields: never
        Insert: {
          debug?: Json | null
          etag?: string | null
          file_path: string
          message?: string | null
          ok?: boolean
          size?: number | null
          synced_at?: string
          ym: string
        }
        Update: {
          debug?: Json | null
          etag?: string | null
          file_path?: string
          message?: string | null
          ok?: boolean
          size?: number | null
          synced_at?: string
          ym?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_ok_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_ok_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_ok_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      rdo_media: {
        Row: {
          created_at: string
          description: string | null
          id: string
          kind: string
          rdo_id: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          rdo_id: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          rdo_id?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rdo_media_rdo_id_fkey"
            columns: ["rdo_id"]
            isOneToOne: false
            referencedRelation: "rdos"
            referencedColumns: ["id"]
          },
        ]
      }
      rdo_scaffolds: {
        Row: {
          created_at: string
          height_m: number | null
          id: string
          length_m: number | null
          location: string | null
          notes: string | null
          operation: string
          quantity: number
          rdo_id: string
          scaffold_type: string | null
          updated_at: string
          width_m: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          height_m?: number | null
          id?: string
          length_m?: number | null
          location?: string | null
          notes?: string | null
          operation?: string
          quantity?: number
          rdo_id: string
          scaffold_type?: string | null
          updated_at?: string
          width_m?: number | null
        }
        Update: {
          created_at?: string
          height_m?: number | null
          id?: string
          length_m?: number | null
          location?: string | null
          notes?: string | null
          operation?: string
          quantity?: number
          rdo_id?: string
          scaffold_type?: string | null
          updated_at?: string
          width_m?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rdo_scaffolds_rdo_id_fkey"
            columns: ["rdo_id"]
            isOneToOne: false
            referencedRelation: "rdos"
            referencedColumns: ["id"]
          },
        ]
      }
      rdo_services: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          location: string | null
          notes: string | null
          productivity: number | null
          quantity: number | null
          rdo_id: string
          team: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description: string
          id?: string
          location?: string | null
          notes?: string | null
          productivity?: number | null
          quantity?: number | null
          rdo_id: string
          team?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          location?: string | null
          notes?: string | null
          productivity?: number | null
          quantity?: number | null
          rdo_id?: string
          team?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rdo_services_rdo_id_fkey"
            columns: ["rdo_id"]
            isOneToOne: false
            referencedRelation: "rdos"
            referencedColumns: ["id"]
          },
        ]
      }
      rdo_signatures: {
        Row: {
          created_at: string
          id: string
          kind: string
          rdo_id: string
          signature_data: string
          signed_at: string
          signer_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          rdo_id: string
          signature_data: string
          signed_at?: string
          signer_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          rdo_id?: string
          signature_data?: string
          signed_at?: string
          signer_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rdo_signatures_rdo_id_fkey"
            columns: ["rdo_id"]
            isOneToOne: false
            referencedRelation: "rdos"
            referencedColumns: ["id"]
          },
        ]
      }
      rdo_user_prefs: {
        Row: {
          created_at: string
          last_work_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_work_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          last_work_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rdo_user_prefs_last_work_id_fkey"
            columns: ["last_work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      rdo_workforce: {
        Row: {
          allocation_id: string | null
          break_minutes: number
          classified_at: string | null
          classified_by: string | null
          collaborator_id: string
          created_at: string
          entry_time: string | null
          exit_time: string | null
          final_classification: string | null
          id: string
          occurrence_status: string
          planned: boolean
          position_id: string | null
          present: boolean
          rdo_id: string
          report_date: string
          reported_note: string | null
          reported_reason: string | null
          split_from_id: string | null
          split_restore: Json | null
          updated_at: string
          work_id: string
          worked_hours: number | null
        }
        ComputedFields: never
        Insert: {
          allocation_id?: string | null
          break_minutes?: number
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id: string
          created_at?: string
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string
          occurrence_status?: string
          planned?: boolean
          position_id?: string | null
          present?: boolean
          rdo_id: string
          report_date: string
          reported_note?: string | null
          reported_reason?: string | null
          split_from_id?: string | null
          split_restore?: Json | null
          updated_at?: string
          work_id: string
          worked_hours?: never
        }
        Update: {
          allocation_id?: string | null
          break_minutes?: number
          classified_at?: string | null
          classified_by?: string | null
          collaborator_id?: string
          created_at?: string
          entry_time?: string | null
          exit_time?: string | null
          final_classification?: string | null
          id?: string
          occurrence_status?: string
          planned?: boolean
          position_id?: string | null
          present?: boolean
          rdo_id?: string
          report_date?: string
          reported_note?: string | null
          reported_reason?: string | null
          split_from_id?: string | null
          split_restore?: Json | null
          updated_at?: string
          work_id?: string
          worked_hours?: never
        }
        Relationships: [
          {
            foreignKeyName: "rdo_workforce_allocation_id_fkey"
            columns: ["allocation_id"]
            isOneToOne: false
            referencedRelation: "daily_allocations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdo_workforce_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdo_workforce_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdo_workforce_rdo_id_fkey"
            columns: ["rdo_id"]
            isOneToOne: false
            referencedRelation: "rdos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdo_workforce_split_from_id_fkey"
            columns: ["split_from_id"]
            isOneToOne: false
            referencedRelation: "rdo_workforce"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdo_workforce_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      rdos: {
        Row: {
          activities: string | null
          client_id: string | null
          created_at: string
          day_hours: string | null
          finalized_at: string | null
          id: string
          notes: string | null
          number: number
          report_date: string
          responsible_name: string | null
          schedule_id: string | null
          shift: string
          status: string
          updated_at: string
          user_id: string | null
          work_id: string
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          client_id?: string | null
          created_at?: string
          day_hours?: string | null
          finalized_at?: string | null
          id?: string
          notes?: string | null
          number?: number
          report_date: string
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id: string
        }
        Update: {
          activities?: string | null
          client_id?: string | null
          created_at?: string
          day_hours?: string | null
          finalized_at?: string | null
          id?: string
          notes?: string | null
          number?: number
          report_date?: string
          responsible_name?: string | null
          schedule_id?: string | null
          shift?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rdos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdos_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rdos_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      result_support_allocations: {
        Row: {
          client_id: string
          collaborator_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          created_at?: string
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_support_allocations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_support_allocations_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      role_page_access: {
        Row: {
          allowed: boolean
          path: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          path: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          path?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      schedule_box_titles: {
        Row: {
          box_key: string
          created_at: string
          id: string
          schedule_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          box_key: string
          created_at?: string
          id?: string
          schedule_id: string
          title: string
          updated_at?: string
        }
        Update: {
          box_key?: string
          created_at?: string
          id?: string
          schedule_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_box_titles_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_box_vt: {
        Row: {
          box_key: string
          created_at: string
          id: string
          overnight: boolean
          pays_bonus: boolean
          pays_vt: boolean
          schedule_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          box_key: string
          created_at?: string
          id?: string
          overnight?: boolean
          pays_bonus?: boolean
          pays_vt: boolean
          schedule_id: string
          updated_at?: string
        }
        Update: {
          box_key?: string
          created_at?: string
          id?: string
          overnight?: boolean
          pays_bonus?: boolean
          pays_vt?: boolean
          schedule_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_box_vt_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_client_visibility: {
        Row: {
          client_id: string
          created_at: string
          id: string
          schedule_date: string
          updated_at: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          schedule_date: string
          updated_at?: string
          visible?: boolean
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          schedule_date?: string
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "schedule_client_visibility_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_person_vt: {
        Row: {
          box_key: string
          collaborator_id: string
          created_at: string
          id: string
          overnight: boolean | null
          pays_bonus: boolean | null
          pays_vt: boolean
          schedule_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          box_key: string
          collaborator_id: string
          created_at?: string
          id?: string
          overnight?: boolean | null
          pays_bonus?: boolean | null
          pays_vt: boolean
          schedule_id: string
          updated_at?: string
        }
        Update: {
          box_key?: string
          collaborator_id?: string
          created_at?: string
          id?: string
          overnight?: boolean | null
          pays_bonus?: boolean | null
          pays_vt?: boolean
          schedule_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_person_vt_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_person_vt_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_presence: {
        Row: {
          schedule_date: string
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          schedule_date: string
          seen_at?: string
          user_id: string
        }
        Update: {
          schedule_date?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      schedule_work_night: {
        Row: {
          created_at: string
          id: string
          schedule_date: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          schedule_date: string
          work_id: string
        }
        Update: {
          created_at?: string
          id?: string
          schedule_date?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_work_night_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_work_travel: {
        Row: {
          created_at: string
          id: string
          pays_bonus: boolean
          schedule_id: string
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          pays_bonus?: boolean
          schedule_id: string
          updated_at?: string
          work_id: string
        }
        Update: {
          created_at?: string
          id?: string
          pays_bonus?: boolean
          schedule_id?: string
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_work_travel_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_work_travel_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_work_vt: {
        Row: {
          created_at: string
          id: string
          pays_vt: boolean
          schedule_id: string
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          pays_vt?: boolean
          schedule_id: string
          updated_at?: string
          work_id: string
        }
        Update: {
          created_at?: string
          id?: string
          pays_vt?: boolean
          schedule_id?: string
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_work_vt_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_work_vt_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      sectors: {
        Row: {
          active: boolean
          created_at: string
          department_id: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          department_id?: string | null
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department_id?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "sectors_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      service_display_prefs: {
        Row: {
          client_id: string
          created_at: string
          hidden_work_ids: string[]
          id: string
          updated_at: string
          user_id: string
          work_order: string[]
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          hidden_work_ids?: string[]
          id?: string
          updated_at?: string
          user_id?: string
          work_order?: string[]
        }
        Update: {
          client_id?: string
          created_at?: string
          hidden_work_ids?: string[]
          id?: string
          updated_at?: string
          user_id?: string
          work_order?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "service_display_prefs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      timesheet_mirror_days: {
        Row: {
          day_kind: string
          extra_min: number
          holiday_min: number
          id: string
          justification: string | null
          mark: string | null
          mirror_id: string
          normal_min: number
          work_date: string
        }
        ComputedFields: never
        Insert: {
          day_kind?: string
          extra_min?: number
          holiday_min?: number
          id?: string
          justification?: string | null
          mark?: string | null
          mirror_id: string
          normal_min?: number
          work_date: string
        }
        Update: {
          day_kind?: string
          extra_min?: number
          holiday_min?: number
          id?: string
          justification?: string | null
          mark?: string | null
          mirror_id?: string
          normal_min?: number
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "timesheet_mirror_days_mirror_id_fkey"
            columns: ["mirror_id"]
            isOneToOne: false
            referencedRelation: "timesheet_mirrors"
            referencedColumns: ["id"]
          },
        ]
      }
      timesheet_mirrors: {
        Row: {
          abonadas_min: number
          collaborator_id: string | null
          cycle_month: string
          days_worked: number
          dsr_min: number
          he100_min: number
          he60_min: number
          id: string
          imported_at: string
          imported_by: string | null
          kind: string
          name: string
          normal_min: number
          period_end: string | null
          period_start: string | null
          registration_number: string
          source_file: string | null
        }
        ComputedFields: never
        Insert: {
          abonadas_min?: number
          collaborator_id?: string | null
          cycle_month: string
          days_worked?: number
          dsr_min?: number
          he100_min?: number
          he60_min?: number
          id?: string
          imported_at?: string
          imported_by?: string | null
          kind: string
          name: string
          normal_min?: number
          period_end?: string | null
          period_start?: string | null
          registration_number: string
          source_file?: string | null
        }
        Update: {
          abonadas_min?: number
          collaborator_id?: string | null
          cycle_month?: string
          days_worked?: number
          dsr_min?: number
          he100_min?: number
          he60_min?: number
          id?: string
          imported_at?: string
          imported_by?: string | null
          kind?: string
          name?: string
          normal_min?: number
          period_end?: string | null
          period_start?: string | null
          registration_number?: string
          source_file?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timesheet_mirrors_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      totvs_agent_keys: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: number
          token_hash: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: number
          token_hash?: string
        }
        Relationships: []
      }
      totvs_order_seen: {
        Row: {
          item: string
          numero: string
          order_number: string
          seen_on: string
        }
        ComputedFields: never
        Insert: {
          item: string
          numero: string
          order_number: string
          seen_on: string
        }
        Update: {
          item?: string
          numero?: string
          order_number?: string
          seen_on?: string
        }
        Relationships: []
      }
      totvs_sc_rows: {
        Row: {
          cc_code: string | null
          description: string
          issued_on: string | null
          item: string
          notes: string | null
          numero: string
          order_item: string | null
          order_number: string | null
          product: string | null
          quantity: number
          read_at: string
          requester_login: string | null
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          cc_code?: string | null
          description?: string
          issued_on?: string | null
          item: string
          notes?: string | null
          numero: string
          order_item?: string | null
          order_number?: string | null
          product?: string | null
          quantity?: number
          read_at?: string
          requester_login?: string | null
          unit?: string | null
        }
        Update: {
          cc_code?: string | null
          description?: string
          issued_on?: string | null
          item?: string
          notes?: string | null
          numero?: string
          order_item?: string | null
          order_number?: string | null
          product?: string | null
          quantity?: number
          read_at?: string
          requester_login?: string | null
          unit?: string | null
        }
        Relationships: []
      }
      totvs_sync_state: {
        Row: {
          agent_error: string | null
          agent_refreshed_at: string | null
          agent_seen_at: string | null
          file_modified_at: string | null
          id: number
          last_error: string | null
          last_error_at: string | null
          last_read_at: string | null
          last_result: string | null
          refresh_requested_at: string | null
          refresh_requested_by: string | null
          row_count: number | null
        }
        ComputedFields: never
        Insert: {
          agent_error?: string | null
          agent_refreshed_at?: string | null
          agent_seen_at?: string | null
          file_modified_at?: string | null
          id?: number
          last_error?: string | null
          last_error_at?: string | null
          last_read_at?: string | null
          last_result?: string | null
          refresh_requested_at?: string | null
          refresh_requested_by?: string | null
          row_count?: number | null
        }
        Update: {
          agent_error?: string | null
          agent_refreshed_at?: string | null
          agent_seen_at?: string | null
          file_modified_at?: string | null
          id?: number
          last_error?: string | null
          last_error_at?: string | null
          last_read_at?: string | null
          last_result?: string | null
          refresh_requested_at?: string | null
          refresh_requested_by?: string | null
          row_count?: number | null
        }
        Relationships: []
      }
      training_cert_data: {
        Row: {
          cert_phrase: string | null
          code: string | null
          default_location: string | null
          is_periodic_label: boolean
          legal_basis: string | null
          norms: string | null
          objectives: string | null
          program: string | null
          schedule_text: string | null
          subject: string | null
          training_id: string
          training_title: string | null
          updated_at: string
          updated_by: string | null
          workload_hours: number | null
          workload_hours_periodic: number | null
        }
        ComputedFields: never
        Insert: {
          cert_phrase?: string | null
          code?: string | null
          default_location?: string | null
          is_periodic_label?: boolean
          legal_basis?: string | null
          norms?: string | null
          objectives?: string | null
          program?: string | null
          schedule_text?: string | null
          subject?: string | null
          training_id: string
          training_title?: string | null
          updated_at?: string
          updated_by?: string | null
          workload_hours?: number | null
          workload_hours_periodic?: number | null
        }
        Update: {
          cert_phrase?: string | null
          code?: string | null
          default_location?: string | null
          is_periodic_label?: boolean
          legal_basis?: string | null
          norms?: string | null
          objectives?: string | null
          program?: string | null
          schedule_text?: string | null
          subject?: string | null
          training_id?: string
          training_title?: string | null
          updated_at?: string
          updated_by?: string | null
          workload_hours?: number | null
          workload_hours_periodic?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "training_cert_data_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: true
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
        ]
      }
      training_certificates: {
        Row: {
          collaborator_id: string
          id: string
          issued_at: string
          issued_by: string | null
          kind: string
          kind_manual: boolean
          snapshot: NonNullable<Json>
          training_date: string
          training_id: string
          tst_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          kind: string
          kind_manual?: boolean
          snapshot: NonNullable<Json>
          training_date: string
          training_id: string
          tst_id?: string | null
          version?: number
        }
        Update: {
          collaborator_id?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          kind?: string
          kind_manual?: boolean
          snapshot?: NonNullable<Json>
          training_date?: string
          training_id?: string
          tst_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "training_certificates_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_certificates_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_certificates_tst_id_fkey"
            columns: ["tst_id"]
            isOneToOne: false
            referencedRelation: "tst_instructors"
            referencedColumns: ["id"]
          },
        ]
      }
      trainings: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
          validity_months: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
          validity_months?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          validity_months?: number
        }
        Relationships: []
      }
      transport_allocations: {
        Row: {
          created_at: string
          departure_time: string | null
          driver_id: string | null
          id: string
          notes: string | null
          passenger_count: number
          purpose: string
          return_time: string | null
          schedule_id: string
          updated_at: string
          vehicle_id: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          departure_time?: string | null
          driver_id?: string | null
          id?: string
          notes?: string | null
          passenger_count?: number
          purpose?: string
          return_time?: string | null
          schedule_id: string
          updated_at?: string
          vehicle_id?: string | null
          work_id?: string | null
        }
        Update: {
          created_at?: string
          departure_time?: string | null
          driver_id?: string | null
          id?: string
          notes?: string | null
          passenger_count?: number
          purpose?: string
          return_time?: string | null
          schedule_id?: string
          updated_at?: string
          vehicle_id?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transport_allocations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_allocations_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "daily_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_allocations_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_allocations_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_passengers: {
        Row: {
          client_id: string
          collaborator_id: string
          created_at: string
          id: string
          schedule_date: string
          sort_order: number
          trip: number
          vehicle_schedule_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          created_at?: string
          id?: string
          schedule_date: string
          sort_order?: number
          trip?: number
          vehicle_schedule_id?: string | null
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          created_at?: string
          id?: string
          schedule_date?: string
          sort_order?: number
          trip?: number
          vehicle_schedule_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transport_passengers_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_passengers_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_passengers_vehicle_schedule_id_fkey"
            columns: ["vehicle_schedule_id"]
            isOneToOne: false
            referencedRelation: "vehicle_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_passengers_parked: {
        Row: {
          client_id: string
          collaborator_id: string
          created_at: string
          driver_id: string
          id: string
          schedule_date: string
          sort_order: number
          trip: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          collaborator_id: string
          created_at?: string
          driver_id: string
          id?: string
          schedule_date: string
          sort_order?: number
          trip?: number
        }
        Update: {
          client_id?: string
          collaborator_id?: string
          created_at?: string
          driver_id?: string
          id?: string
          schedule_date?: string
          sort_order?: number
          trip?: number
        }
        Relationships: []
      }
      transport_trips: {
        Row: {
          client_id: string
          created_at: string
          id: string
          label: string | null
          trip: number
          vehicle_schedule_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          label?: string | null
          trip: number
          vehicle_schedule_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          label?: string | null
          trip?: number
          vehicle_schedule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transport_trips_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transport_trips_vehicle_schedule_id_fkey"
            columns: ["vehicle_schedule_id"]
            isOneToOne: false
            referencedRelation: "vehicle_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_voucher_rules: {
        Row: {
          active: boolean
          amount: number
          applies_to_collaborators: boolean
          applies_to_drivers: boolean
          calculation_type: string
          created_at: string
          id: string
          maximum_distance: number | null
          minimum_distance: number
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          applies_to_collaborators?: boolean
          applies_to_drivers?: boolean
          calculation_type?: string
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
          name: string
        }
        Update: {
          active?: boolean
          amount?: number
          applies_to_collaborators?: boolean
          applies_to_drivers?: boolean
          calculation_type?: string
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
          name?: string
        }
        Relationships: []
      }
      travel_bonus_rules: {
        Row: {
          active: boolean
          bonus_amount: number
          calculation_type: Database["public"]["Enums"]["bonus_calculation_type"]
          created_at: string
          id: string
          maximum_distance: number | null
          minimum_distance: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bonus_amount?: number
          calculation_type?: Database["public"]["Enums"]["bonus_calculation_type"]
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
        }
        Update: {
          active?: boolean
          bonus_amount?: number
          calculation_type?: Database["public"]["Enums"]["bonus_calculation_type"]
          created_at?: string
          id?: string
          maximum_distance?: number | null
          minimum_distance?: number
        }
        Relationships: []
      }
      tst_instructors: {
        Row: {
          active: boolean
          company: string | null
          council: string | null
          cpf: string | null
          created_at: string
          full_name: string
          id: string
          notes: string | null
          registration: string | null
          role_title: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          company?: string | null
          council?: string | null
          cpf?: string | null
          created_at?: string
          full_name: string
          id?: string
          notes?: string | null
          registration?: string | null
          role_title?: string | null
        }
        Update: {
          active?: boolean
          company?: string | null
          council?: string | null
          cpf?: string | null
          created_at?: string
          full_name?: string
          id?: string
          notes?: string | null
          registration?: string | null
          role_title?: string | null
        }
        Relationships: []
      }
      user_page_access: {
        Row: {
          allowed: boolean
          id: string
          path: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          id?: string
          path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          id?: string
          path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_saved_signatures: {
        Row: {
          created_at: string
          signature_data: string
          signer_name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          signature_data: string
          signer_name: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          signature_data?: string
          signer_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      users_profiles: {
        Row: {
          access_group_id: string | null
          active: boolean
          created_at: string
          email: string
          full_name: string
          id: string
          pending: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_group_id?: string | null
          active?: boolean
          created_at?: string
          email?: string
          full_name?: string
          id: string
          pending?: boolean
          updated_at?: string
        }
        Update: {
          access_group_id?: string | null
          active?: boolean
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          pending?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_profiles_access_group_id_fkey"
            columns: ["access_group_id"]
            isOneToOne: false
            referencedRelation: "access_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      va_overrides: {
        Row: {
          collaborator_id: string
          updated_at: string
          value: number
          ym: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          updated_at?: string
          value: number
          ym: string
        }
        Update: {
          collaborator_id?: string
          updated_at?: string
          value?: number
          ym?: string
        }
        Relationships: []
      }
      va_settings: {
        Row: {
          abono_reasons: string[]
          base_value: number
          id: boolean
          justified_reasons: string[]
          pct1: number
          pct2: number
          pct3: number
          tolerance_min: number
          unjustified_reasons: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          abono_reasons?: string[]
          base_value?: number
          id?: boolean
          justified_reasons?: string[]
          pct1?: number
          pct2?: number
          pct3?: number
          tolerance_min?: number
          unjustified_reasons?: string[]
          updated_at?: string
        }
        Update: {
          abono_reasons?: string[]
          base_value?: number
          id?: boolean
          justified_reasons?: string[]
          pct1?: number
          pct2?: number
          pct3?: number
          tolerance_min?: number
          unjustified_reasons?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      vacations: {
        Row: {
          collaborator_id: string
          created_at: string
          end_date: string
          id: string
          notes: string | null
          start_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          collaborator_id: string
          created_at?: string
          end_date: string
          id?: string
          notes?: string | null
          start_date: string
          status?: string
        }
        Update: {
          collaborator_id?: string
          created_at?: string
          end_date?: string
          id?: string
          notes?: string | null
          start_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacations_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_maintenance_plans: {
        Row: {
          base_date: string | null
          base_km: number | null
          interval_km: number | null
          interval_months: number | null
          km_reading: number | null
          km_reading_date: string | null
          next_items: NonNullable<Json>
          notes: string | null
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          base_date?: string | null
          base_km?: number | null
          interval_km?: number | null
          interval_months?: number | null
          km_reading?: number | null
          km_reading_date?: string | null
          next_items?: NonNullable<Json>
          notes?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          base_date?: string | null
          base_km?: number | null
          interval_km?: number | null
          interval_months?: number | null
          km_reading?: number | null
          km_reading_date?: string | null
          next_items?: NonNullable<Json>
          notes?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_plans_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: true
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_maintenance_records: {
        Row: {
          cost: number | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          km: number | null
          service_date: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          cost?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          km?: number | null
          service_date: string
          vehicle_id: string
        }
        Update: {
          cost?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          km?: number | null
          service_date?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_records_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_schedules: {
        Row: {
          adm_place: string | null
          auto_integration: boolean
          client_id: string | null
          created_at: string
          driver_bonus: boolean
          driver_id: string | null
          driver_toggle: boolean
          external_place: string | null
          extra_client_ids: string[]
          extra_driver_ids: string[]
          extra_driver_toggles: boolean[]
          extra_km: number
          extra_places: string[]
          extra_requester_ids: string[]
          extra_work_ids: string[]
          id: string
          is_external: boolean
          is_maintenance: boolean
          is_suzano_local: boolean
          km: number
          maintenance_kind: string | null
          notes: string | null
          place_toll: number | null
          requester_id: string | null
          schedule_date: string
          trips: number
          updated_at: string
          vehicle_id: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          adm_place?: string | null
          auto_integration?: boolean
          client_id?: string | null
          created_at?: string
          driver_bonus?: boolean
          driver_id?: string | null
          driver_toggle?: boolean
          external_place?: string | null
          extra_client_ids?: string[]
          extra_driver_ids?: string[]
          extra_driver_toggles?: boolean[]
          extra_km?: number
          extra_places?: string[]
          extra_requester_ids?: string[]
          extra_work_ids?: string[]
          id?: string
          is_external?: boolean
          is_maintenance?: boolean
          is_suzano_local?: boolean
          km?: number
          maintenance_kind?: string | null
          notes?: string | null
          place_toll?: number | null
          requester_id?: string | null
          schedule_date: string
          trips?: number
          updated_at?: string
          vehicle_id: string
          work_id?: string | null
        }
        Update: {
          adm_place?: string | null
          auto_integration?: boolean
          client_id?: string | null
          created_at?: string
          driver_bonus?: boolean
          driver_id?: string | null
          driver_toggle?: boolean
          external_place?: string | null
          extra_client_ids?: string[]
          extra_driver_ids?: string[]
          extra_driver_toggles?: boolean[]
          extra_km?: number
          extra_places?: string[]
          extra_requester_ids?: string[]
          extra_work_ids?: string[]
          id?: string
          is_external?: boolean
          is_maintenance?: boolean
          is_suzano_local?: boolean
          km?: number
          maintenance_kind?: string | null
          notes?: string | null
          place_toll?: number | null
          requester_id?: string | null
          schedule_date?: string
          trips?: number
          updated_at?: string
          vehicle_id?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_schedules_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_schedules_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_schedules_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_schedules_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_view_prefs: {
        Row: {
          created_at: string
          hidden_vehicle_ids: string[]
          updated_at: string
          user_id: string
          vehicle_order: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hidden_vehicle_ids?: string[]
          updated_at?: string
          user_id: string
          vehicle_order?: string[]
        }
        Update: {
          created_at?: string
          hidden_vehicle_ids?: string[]
          updated_at?: string
          user_id?: string
          vehicle_order?: string[]
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          assign_by_work: boolean
          base_client_id: string | null
          bed_length_m: number | null
          bed_width_m: number | null
          brand: string | null
          cargo_capacity_kg: number | null
          cargo_volume_m3: number | null
          cnh_category: string | null
          color: string | null
          created_at: string
          fuel_type: string | null
          has_crane: boolean
          id: string
          km_rate: number | null
          model: string | null
          monthly_rent: number
          notes: string | null
          ownership: string
          passenger_capacity: number
          plate: string
          status: Database["public"]["Enums"]["vehicle_status"]
          type: string | null
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          assign_by_work?: boolean
          base_client_id?: string | null
          bed_length_m?: number | null
          bed_width_m?: number | null
          brand?: string | null
          cargo_capacity_kg?: number | null
          cargo_volume_m3?: number | null
          cnh_category?: string | null
          color?: string | null
          created_at?: string
          fuel_type?: string | null
          has_crane?: boolean
          id?: string
          km_rate?: number | null
          model?: string | null
          monthly_rent?: number
          notes?: string | null
          ownership?: string
          passenger_capacity?: number
          plate: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          type?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          assign_by_work?: boolean
          base_client_id?: string | null
          bed_length_m?: number | null
          bed_width_m?: number | null
          brand?: string | null
          cargo_capacity_kg?: number | null
          cargo_volume_m3?: number | null
          cnh_category?: string | null
          color?: string | null
          created_at?: string
          fuel_type?: string | null
          has_crane?: boolean
          id?: string
          km_rate?: number | null
          model?: string | null
          monthly_rent?: number
          notes?: string | null
          ownership?: string
          passenger_capacity?: number
          plate?: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          type?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_base_client_id_fkey"
            columns: ["base_client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      work_base_teams: {
        Row: {
          active: boolean
          collaborator_id: string
          created_at: string
          end_date: string | null
          id: string
          notes: string | null
          position_id: string | null
          start_date: string
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          collaborator_id: string
          created_at?: string
          end_date?: string | null
          id?: string
          notes?: string | null
          position_id?: string | null
          start_date?: string
          updated_at?: string
          work_id: string
        }
        Update: {
          active?: boolean
          collaborator_id?: string
          created_at?: string
          end_date?: string | null
          id?: string
          notes?: string | null
          position_id?: string | null
          start_date?: string
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_base_teams_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_base_teams_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_base_teams_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      work_entries: {
        Row: {
          amount: number
          category: string
          competence_month: string | null
          created_at: string
          description: string | null
          entry_date: string
          id: string
          industry_invoice_id: string | null
          industry_order_id: string | null
          industry_part: string | null
          industry_part_ref: string | null
          purchase_cc_id: string | null
          purchase_item_key: string | null
          recurrence_id: string | null
          recurrence_month: string | null
          split_group: string | null
          split_note: string | null
          split_total: number | null
          sync_cancelled: boolean
          sync_note_id: string | null
          sync_split_note_id: string | null
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category: string
          competence_month?: string | null
          created_at?: string
          description?: string | null
          entry_date: string
          id?: string
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string
          work_id: string
        }
        Update: {
          amount?: number
          category?: string
          competence_month?: string | null
          created_at?: string
          description?: string | null
          entry_date?: string
          id?: string
          industry_invoice_id?: string | null
          industry_order_id?: string | null
          industry_part?: string | null
          industry_part_ref?: string | null
          purchase_cc_id?: string | null
          purchase_item_key?: string | null
          recurrence_id?: string | null
          recurrence_month?: string | null
          split_group?: string | null
          split_note?: string | null
          split_total?: number | null
          sync_cancelled?: boolean
          sync_note_id?: string | null
          sync_split_note_id?: string | null
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_entries_industry_invoice_id_fkey"
            columns: ["industry_invoice_id"]
            isOneToOne: false
            referencedRelation: "industry_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_industry_order_id_fkey"
            columns: ["industry_order_id"]
            isOneToOne: false
            referencedRelation: "industry_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_purchase_cc_id_fkey"
            columns: ["purchase_cc_id"]
            isOneToOne: false
            referencedRelation: "purchase_cc_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_recurrence_id_fkey"
            columns: ["recurrence_id"]
            isOneToOne: false
            referencedRelation: "work_entry_recurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_sync_note_id_fkey"
            columns: ["sync_note_id"]
            isOneToOne: false
            referencedRelation: "billing_sync_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_sync_split_note_id_fkey"
            columns: ["sync_split_note_id"]
            isOneToOne: false
            referencedRelation: "billing_sync_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_entries_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      work_entry_recurrences: {
        Row: {
          active: boolean
          amount: number
          category: string
          created_at: string
          created_by: string | null
          description: string
          end_month: string | null
          id: string
          start_month: string
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          description?: string
          end_month?: string | null
          id?: string
          start_month: string
          updated_at?: string
          work_id: string
        }
        Update: {
          active?: boolean
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string
          end_month?: string | null
          id?: string
          start_month?: string
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_entry_recurrences_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      work_progress: {
        Row: {
          created_at: string
          id: string
          month: string
          percent: number
          updated_at: string
          work_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          month: string
          percent?: number
          updated_at?: string
          work_id: string
        }
        Update: {
          created_at?: string
          id?: string
          month?: string
          percent?: number
          updated_at?: string
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_progress_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      work_requirements: {
        Row: {
          active: boolean
          blocking: boolean
          created_at: string
          id: string
          mandatory: boolean
          requirement_id: string | null
          requirement_label: string | null
          requirement_type: Database["public"]["Enums"]["requirement_type"]
          work_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          blocking?: boolean
          created_at?: string
          id?: string
          mandatory?: boolean
          requirement_id?: string | null
          requirement_label?: string | null
          requirement_type: Database["public"]["Enums"]["requirement_type"]
          work_id: string
        }
        Update: {
          active?: boolean
          blocking?: boolean
          created_at?: string
          id?: string
          mandatory?: boolean
          requirement_id?: string | null
          requirement_label?: string | null
          requirement_type?: Database["public"]["Enums"]["requirement_type"]
          work_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_requirements_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      work_shifts: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_default: boolean
          name: string
          schedule: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          schedule?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          schedule?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      works: {
        Row: {
          active: boolean
          address: string | null
          budget_cost: number
          budget_items: NonNullable<Json>
          cc_suffix: string | null
          city: string | null
          client: string | null
          client_id: string | null
          code: string | null
          contract_enabled: boolean
          contract_months: number
          created_at: string
          distance_km: number | null
          entry_time: string | null
          estimated_travel_time: number | null
          exit_time: string | null
          exit_time_weekend: string | null
          expected_end_date: string | null
          hh_enabled: boolean
          hh_rates: NonNullable<Json>
          id: string
          is_billing_saldo: boolean
          is_stock: boolean
          latitude: number | null
          longitude: number | null
          monthly_enabled: boolean
          name: string
          neighborhood: string | null
          night_shift: boolean
          notes: string | null
          number: string | null
          order_number: string | null
          order_value: number
          orders: NonNullable<Json>
          quote_number: string | null
          rdo_general: boolean
          rental_enabled: boolean
          start_date: string | null
          state: string | null
          status: Database["public"]["Enums"]["work_status"]
          manager_id: string | null
          supervisor_id: string | null
          updated_at: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          budget_cost?: number
          budget_items?: NonNullable<Json>
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean
          contract_months?: number
          created_at?: string
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean
          hh_rates?: NonNullable<Json>
          id?: string
          is_billing_saldo?: boolean
          is_stock?: boolean
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean
          name: string
          neighborhood?: string | null
          night_shift?: boolean
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number
          orders?: NonNullable<Json>
          quote_number?: string | null
          rdo_general?: boolean
          rental_enabled?: boolean
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"]
          manager_id?: string | null
          supervisor_id?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          active?: boolean
          address?: string | null
          budget_cost?: number
          budget_items?: NonNullable<Json>
          cc_suffix?: string | null
          city?: string | null
          client?: string | null
          client_id?: string | null
          code?: string | null
          contract_enabled?: boolean
          contract_months?: number
          created_at?: string
          distance_km?: number | null
          entry_time?: string | null
          estimated_travel_time?: number | null
          exit_time?: string | null
          exit_time_weekend?: string | null
          expected_end_date?: string | null
          hh_enabled?: boolean
          hh_rates?: NonNullable<Json>
          id?: string
          is_billing_saldo?: boolean
          is_stock?: boolean
          latitude?: number | null
          longitude?: number | null
          monthly_enabled?: boolean
          name?: string
          neighborhood?: string | null
          night_shift?: boolean
          notes?: string | null
          number?: string | null
          order_number?: string | null
          order_value?: number
          orders?: NonNullable<Json>
          quote_number?: string | null
          rdo_general?: boolean
          rental_enabled?: boolean
          start_date?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["work_status"]
          manager_id?: string | null
          supervisor_id?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "works_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "works_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _andam_move: {
        Args: {
          _fc: string
          _fl: string
          _fw: string
          _item: string
          _kind: string
          _note: string
          _qty: number
          _tc: string
          _tl: string
          _tw: string
        }
        Returns: undefined
      }
      access_group_by_cargo: { Args: { _user: string }; Returns: string }
      alm_access_set: {
        Args: { _level: string; _user: string }
        Returns: undefined
      }
      alm_can_serve: { Args: { _wh: string }; Returns: boolean }
      alm_category_save: {
        Args: { _active: boolean; _id: string; _name: string }
        Returns: string
      }
      alm_check_work: {
        Args: { _client: string; _work: string }
        Returns: undefined
      }
      alm_general: { Args: { _edit: boolean }; Returns: boolean }
      alm_generate_sc: {
        Args: { _note?: string; _req: string }
        Returns: string
      }
      alm_is_manager: { Args: Record<PropertyKey, never>; Returns: boolean }
      alm_is_resp: { Args: { _wh: string }; Returns: boolean }
      alm_item_add: { Args: { _i: Json; _req: string }; Returns: string }
      alm_item_delete: { Args: { _id: string }; Returns: undefined }
      alm_item_edit: { Args: { _id: string; _p: Json }; Returns: undefined }
      alm_item_insert: {
        Args: { _i: Json; _no: number; _req: string }
        Returns: string
      }
      alm_item_save: { Args: { _p: Json }; Returns: string }
      alm_item_set: { Args: { _id: string; _p: Json }; Returns: undefined }
      alm_items_import: { Args: { _rows: Json }; Returns: Json }
      alm_locations_generate: {
        Args: { _aisles: number; _bays: number; _levels: number; _wh: string }
        Returns: number
      }
      alm_log: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _item: string
          _req: string
        }
        Returns: undefined
      }
      alm_loss_register: {
        Args: { _item: string; _p: Json; _qty: number }
        Returns: string
      }
      alm_maintenance_return: {
        Args: { _id: string; _ok: number; _p: Json; _scrap: number }
        Returns: undefined
      }
      alm_maintenance_send: {
        Args: { _item: string; _p: Json; _qty: number; _wh: string }
        Returns: string
      }
      alm_need_serve: { Args: { _wh: string }; Returns: undefined }
      alm_notify_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      alm_receipts_pending: { Args: Record<PropertyKey, never>; Returns: Json }
      alm_receive: {
        Args: {
          _item: string
          _p: Json
          _purchase_item: string
          _qty: number
          _unit_cost: number
        }
        Returns: undefined
      }
      alm_req_visible: { Args: { _req: string }; Returns: boolean }
      alm_request_cancel: {
        Args: { _reason: string; _req: string }
        Returns: undefined
      }
      alm_request_create: { Args: { _items: Json; _p: Json }; Returns: string }
      alm_request_item_delete: { Args: { _id: string }; Returns: undefined }
      alm_request_update: {
        Args: { _p: Json; _req: string }
        Returns: undefined
      }
      alm_stock_apply: {
        Args: {
          _delta: number
          _item: string
          _m: Json
          _unit_cost: number
          _wh: string
        }
        Returns: string
      }
      alm_stock_config: {
        Args: { _item: string; _p: Json; _wh: string }
        Returns: undefined
      }
      alm_stock_count: {
        Args: { _counted: number; _item: string; _p: Json; _wh: string }
        Returns: number
      }
      alm_stock_import: { Args: { _rows: Json; _wh: string }; Returns: Json }
      alm_stock_in: {
        Args: {
          _item: string
          _p: Json
          _qty: number
          _unit_cost: number
          _wh: string
        }
        Returns: string
      }
      alm_stock_out: {
        Args: { _item: string; _p: Json; _qty: number; _wh: string }
        Returns: string
      }
      alm_stock_reader: { Args: Record<PropertyKey, never>; Returns: boolean }
      alm_stock_transfer: {
        Args: {
          _from: string
          _item: string
          _p: Json
          _qty: number
          _to: string
        }
        Returns: string
      }
      alm_toolbox_close: { Args: { _box: string }; Returns: undefined }
      alm_toolbox_move: {
        Args: { _box: string; _item: string; _qty: number }
        Returns: undefined
      }
      alm_toolbox_save: { Args: { _p: Json }; Returns: string }
      alm_warehouse_save: { Args: { _p: Json }; Returns: string }
      andam_adjust: {
        Args: {
          _client: string
          _delta: number
          _item: string
          _location: string
          _note: string
          _work: string
        }
        Returns: undefined
      }
      andam_any_page: { Args: Record<PropertyKey, never>; Returns: boolean }
      andam_can: { Args: { _page: string }; Returns: boolean }
      andam_client_ok: { Args: { _client: string }; Returns: boolean }
      andam_finalize_inventory: { Args: { _inv: string }; Returns: undefined }
      andam_flow_advance: {
        Args: { _action: string; _note?: string; _req: string }
        Returns: undefined
      }
      andam_flow_set_qty: {
        Args: { _field: string; _line: string; _qty: number }
        Returns: undefined
      }
      andam_flow_user: { Args: { _key: string }; Returns: boolean }
      andam_req_visible: { Args: { _req: string }; Returns: boolean }
      andam_romaneio_receive: { Args: { _rom: string }; Returns: undefined }
      andam_romaneio_return: { Args: { _rom: string }; Returns: undefined }
      andam_romaneio_send: { Args: { _rom: string }; Returns: undefined }
      andam_transfer: {
        Args: {
          _from_client: string
          _from_loc: string
          _from_work: string
          _item: string
          _note: string
          _qty: number
          _to_client: string
          _to_loc: string
          _to_work: string
        }
        Returns: undefined
      }
      appointment_complete: {
        Args: { _date: string; _id: string; _time?: string }
        Returns: string
      }
      billing_client_key: { Args: { v: string }; Returns: string }
      billing_client_normalized: { Args: { v: string }; Returns: string }
      billing_doc_key: { Args: { v: string }; Returns: string }
      billing_entry_desc: {
        Args: { p_note: Json; p_work: string }
        Returns: string
      }
      billing_entry_ref: {
        Args: { p_order: string; p_quote: string; p_work: string }
        Returns: string
      }
      billing_note_post_to_work: {
        Args: { _note: string; _work: string }
        Returns: string
      }
      billing_note_replace: {
        Args: { _entry: string; _note: string }
        Returns: undefined
      }
      billing_purge_cross_duplicates: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      billing_quote_key: { Args: { v: string }; Returns: string }
      billing_saldo_work: { Args: { p_client: string }; Returns: string }
      billing_same_as_services: {
        Args: {
          p_cents: number
          p_invoice: string
          p_issued: string
          p_order: string
        }
        Returns: boolean
      }
      billing_sem_nf_supersede: {
        Args: { p_note: string; p_run: string }
        Returns: boolean
      }
      billing_sync_import_external: {
        Args: { p_notes: Json; p_run: string }
        Returns: Json
      }
      billing_sync_process: {
        Args: { p_notes: Json; p_run: string }
        Returns: Json
      }
      billing_sync_start: { Args: { p_kind?: string }; Returns: string }
      can_access_client: { Args: { _client_id: string }; Returns: boolean }
      can_access_page: { Args: { _path: string }; Returns: boolean }
      can_access_page_strict: { Args: { _path: string }; Returns: boolean }
      can_access_rdo: { Args: { _rdo_id: string }; Returns: boolean }
      can_access_work: { Args: { _work_id: string }; Returns: boolean }
      can_edit_rdo: { Args: { _rdo_id: string }; Returns: boolean }
      can_manage_prize_hours: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_see_salary: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_write: { Args: Record<PropertyKey, never>; Returns: boolean }
      candidate_sync_acquire: { Args: { p_token: string }; Returns: boolean }
      candidate_sync_claim: { Args: { p_id: string }; Returns: boolean }
      city_holiday_on: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["city_holiday_catalog"]["Row"],
            Database["public"]["Tables"]["city_holiday_catalog"]["ComputedFields"]
          >
          y: number
        }
        Returns: string
      }
      classify_occurrence: {
        Args: { _key: string; _workforce_id: string }
        Returns: string
      }
      collaborator_apply_termination: {
        Args: { _collaborator_id: string; _date: string }
        Returns: undefined
      }
      collaborator_off_on: {
        Args: { _collab: string; _date: string }
        Returns: boolean
      }
      collaborator_rate_on: {
        Args: { p_collaborator: string; p_date: string }
        Returns: number
      }
      conference_editor: { Args: Record<PropertyKey, never>; Returns: boolean }
      copy_service_split: {
        Args: { _client_id: string; _date: string }
        Returns: number
      }
      copy_transport_prev: {
        Args: { _client_id: string; _date: string }
        Returns: number
      }
      create_client_service: {
        Args: { _client_id: string; _name: string; _supervisor_id?: string; _manager_id?: string }
        Returns: string
      }
      day_off_remove_day: {
        Args: { _collaborator_id: string; _date: string; _whole?: boolean }
        Returns: undefined
      }
      docs_editor: { Args: Record<PropertyKey, never>; Returns: boolean }
      driver_bonus_default: { Args: { _driver_id: string }; Returns: boolean }
      easter_date: { Args: { y: number }; Returns: string }
      ensure_schedule: { Args: { _date: string }; Returns: string }
      epi_can_operate: { Args: Record<PropertyKey, never>; Returns: boolean }
      epi_sheet_expiry: {
        Args: { _collab: string; _delivered: string }
        Returns: string
      }
      epi_stock_out: { Args: { _delivery: string }; Returns: number }
      epi_validity_for: { Args: { _collab: string }; Returns: number }
      fleet_expenses_replace: {
        Args: { p_file: string; p_rows: Json; p_source: string }
        Returns: number
      }
      fleet_fuel_notes_sync: {
        Args: { p_docs: Json; p_month: string; p_notes: Json }
        Returns: number
      }
      fleet_invoices_sync: { Args: { p_rows: Json }; Returns: number }
      generate_recurring_entries: {
        Args: { _work_ids?: string[] }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hiring_mail_recipients: {
        Args: { _client_ids: string[] }
        Returns: {
          cc_emails: string[]
          client_id: string
          to_emails: string[]
        }[]
      }
      holiday_editor: { Args: Record<PropertyKey, never>; Returns: boolean }
      holiday_move: {
        Args: { _client_id?: string; _date: string; _new_date: string }
        Returns: undefined
      }
      holiday_remove: { Args: { _id: string }; Returns: undefined }
      holidays_sync_year: { Args: { y: number }; Returns: number }
      industry_add_work_order: {
        Args: { _date: string; _number: string; _value: number; _work: string }
        Returns: undefined
      }
      industry_invoice_launch: {
        Args: { _invoice: string; _work: string }
        Returns: number
      }
      industry_invoice_reverse: {
        Args: { _invoice: string }
        Returns: undefined
      }
      industry_order_assign: {
        Args: { _order: string; _work: string }
        Returns: number
      }
      industry_part_work: { Args: { _service: string }; Returns: string }
      industry_sync_apply: {
        Args: {
          p_file: string
          p_month: string
          p_rows: Json
          p_run: string
          p_source: string
        }
        Returns: Json
      }
      industry_sync_parts: { Args: { _oid: string }; Returns: undefined }
      integration_transport_summary: {
        Args: { _client_id: string; _date: string }
        Returns: Json
      }
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_cliente: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_hiring_rh: { Args: Record<PropertyKey, never>; Returns: boolean }
      medical_sync_acquire: { Args: { p_token: string }; Returns: boolean }
      medical_sync_claim: { Args: { p_id: string }; Returns: boolean }
      medical_sync_store: { Args: { p: Json }; Returns: boolean }
      menu_badge_counts: {
        Args: {
          p_billing: boolean
          p_docs: boolean
          p_orders: boolean
          p_purchases: boolean
          p_today: string
        }
        Returns: Json
      }
      move_allocation_service: {
        Args: { _alloc_id: string; _work_id: string }
        Returns: undefined
      }
      norm_city: { Args: { t: string }; Returns: string }
      notif_buyer_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      notif_collaborator_of_user: { Args: { _user: string }; Returns: string }
      notif_whatsapp_phone: { Args: { _user: string }; Returns: string }
      notification_deliveries_claim: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          body: string
          channel: string
          email: string
          id: string
          kind: string
          link: string
          phone: string
          ref: string
          title: string
          user_id: string
        }[]
      }
      notification_digest_rows: {
        Args: { _user: string }
        Returns: {
          client_name: string
          due_date: string
          id: string
          number: string
          role: string
          status: string
        }[]
      }
      notification_digests_due: {
        Args: Record<PropertyKey, never>
        Returns: {
          day: string
          full_name: string
          phone: string
          user_id: string
        }[]
      }
      notification_my_contact: {
        Args: Record<PropertyKey, never>
        Returns: {
          collaborator_phone: string
          email: string
        }[]
      }
      notification_send_test: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      notify_user: {
        Args: {
          _body: string
          _dedupe: string
          _entity_id: string
          _entity_type: string
          _kind: string
          _link: string
          _module: string
          _ref: string
          _title: string
          _user: string
        }
        Returns: string
      }
      overview_period_data: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      plan_integration_transport: {
        Args: { _client_id: string; _date: string }
        Returns: Json
      }
      prev_business_day: { Args: { _date: string }; Returns: string }
      purchase_alcada_editor: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      purchase_alcada_has: {
        Args: { _a: string; _uid: string }
        Returns: boolean
      }
      purchase_alcada_members: { Args: { _a: string }; Returns: string[] }
      purchase_alcada_set: {
        Args: { _alcada: string; _on: boolean; _user: string }
        Returns: undefined
      }
      purchase_apply_policy: {
        Args: { _entries: Json; _line: string; _summary: Json }
        Returns: number
      }
      purchase_can_edit: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_can_see: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_client_gestor_users: {
        Args: { _client: string }
        Returns: string[]
      }
      purchase_client_manager: { Args: { _client: string }; Returns: string }
      purchase_client_substitute: {
        Args: { _client: string; _manager: string }
        Returns: string
      }
      purchase_deadline_level: {
        Args: {
          _advance: number
          _due: string
          _today: string
          _urgent: number
        }
        Returns: string
      }
      purchase_effective_approver: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      purchase_fa_ack: { Args: { _id: string }; Returns: undefined }
      purchase_fa_budget: { Args: { _id: string }; Returns: number }
      purchase_fa_can_decide: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_fa_decide: {
        Args: { _approve: boolean; _id: string; _notes: string }
        Returns: undefined
      }
      purchase_fa_director: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      purchase_fa_exec_for: { Args: { _client: string }; Returns: string[] }
      purchase_fa_is_exec: { Args: { _uid: string }; Returns: boolean }
      purchase_fa_is_gestor: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_fa_item_decide: {
        Args: { _item: string; _reason: string; _status: string }
        Returns: undefined
      }
      purchase_fa_item_in_budget: {
        Args: {
          _item: string
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_fa_items_all: {
        Args: { _id: string; _reason: string; _status: string }
        Returns: undefined
      }
      purchase_fa_items_over: {
        Args: { _id: string; _snapshot: Json }
        Returns: boolean
      }
      purchase_fa_my_gestor_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      purchase_fa_my_perms: { Args: Record<PropertyKey, never>; Returns: Json }
      purchase_fa_oper_items: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      purchase_fa_recall: { Args: { _id: string }; Returns: undefined }
      purchase_fa_restore_items: { Args: { _id: string }; Returns: undefined }
      purchase_fa_rule: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      purchase_fa_rule_of:
        | {
            Args: { _budget: number; _due: string; _total: number }
            Returns: string
          }
        | {
            Args: {
              _budget: number
              _due: string
              _over_items: boolean
              _total: number
            }
            Returns: string
          }
      purchase_fa_send: {
        Args: { _id: string; _notes: string; _snapshot: Json; _total: number }
        Returns: string
      }
      purchase_fa_side: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      purchase_fa_vitoria: { Args: Record<PropertyKey, never>; Returns: string }
      purchase_fixed_observers: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      purchase_is_approver_of: {
        Args: { _requester: string }
        Returns: boolean
      }
      purchase_is_buyer: { Args: Record<PropertyKey, never>; Returns: boolean }
      purchase_item_set: {
        Args: { _date?: string; _item: string; _order: string; _status: string }
        Returns: undefined
      }
      purchase_item_set_file: {
        Args: { _item: string; _path: string }
        Returns: undefined
      }
      purchase_my_pending_validation: {
        Args: Record<PropertyKey, never>
        Returns: {
          due_date: string
        }[]
      }
      purchase_notif_desc: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: string
      }
      purchase_notify_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purchase_quote_can_write: { Args: { _request: string }; Returns: boolean }
      purchase_rec_choose: {
        Args: { _item: string; _quote_item: string }
        Returns: undefined
      }
      purchase_rec_set_criteria: {
        Args: { _criteria: string[]; _id: string }
        Returns: undefined
      }
      purchase_replace_entries: {
        Args: {
          _entries: Json
          _line: string
          _reason: string
          _status: string
        }
        Returns: number
      }
      purchase_request_buyer_cancel: {
        Args: { _id: string; _notes: string }
        Returns: undefined
      }
      purchase_request_buyer_edit: {
        Args: { _field: string; _id: string; _value: string }
        Returns: undefined
      }
      purchase_request_cancel: { Args: { _id: string }; Returns: undefined }
      purchase_request_create: { Args: { _p: Json }; Returns: string }
      purchase_request_create_totvs: {
        Args: {
          _number: string
          _observers?: string[]
          _p?: Json
          _photo: string
        }
        Returns: string
      }
      purchase_request_decide: {
        Args: { _approve: boolean; _id: string; _notes: string }
        Returns: undefined
      }
      purchase_request_recall: { Args: { _id: string }; Returns: undefined }
      purchase_request_return: {
        Args: { _id: string; _notes: string; _target?: string }
        Returns: undefined
      }
      purchase_request_send: { Args: { _id: string }; Returns: string }
      purchase_request_send_core: { Args: { _id: string }; Returns: string }
      purchase_request_set_status: {
        Args: { _date?: string; _id: string; _notes: string; _status: string }
        Returns: undefined
      }
      purchase_request_set_system: {
        Args: { _id: string; _system: string; _totvs_number?: string }
        Returns: string
      }
      purchase_request_validator_open: {
        Args: { _id: string; _open: boolean }
        Returns: undefined
      }
      purchase_requester_key: { Args: { _name: string }; Returns: string }
      purchase_user_of_collaborator: {
        Args: { _collab: string }
        Returns: string
      }
      purchase_validation_any: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      purchase_validation_is_gestor: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["purchase_requests"]["Row"],
            Database["public"]["Tables"]["purchase_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      push_subscription_save: {
        Args: {
          _auth: string
          _endpoint: string
          _p256dh: string
          _ua?: string
        }
        Returns: undefined
      }
      rdo_add_integration: {
        Args: {
          _collaborator_id: string
          _entry: string
          _exit: string
          _rdo_id: string
        }
        Returns: undefined
      }
      rdo_add_worker: {
        Args: {
          _collaborator_id: string
          _entry: string
          _exit: string
          _position_id: string
          _rdo_id: string
        }
        Returns: undefined
      }
      rdo_day_times: {
        Args: { _rdo_id: string }
        Returns: Record<string, unknown>
      }
      rdo_general_work: { Args: { _client_id: string }; Returns: string }
      rdo_move_targets: {
        Args: { _wf_id: string }
        Returns: {
          client_name: string
          locked: boolean
          work_id: string
          work_name: string
        }[]
      }
      rdo_move_worker: {
        Args: { _wf_id: string; _work_id: string }
        Returns: string
      }
      rdo_report_absence: {
        Args: { _note: string; _reason: string; _wf_id: string }
        Returns: undefined
      }
      rdo_set_day_hours: {
        Args: { _mode: string; _rdo_id: string }
        Returns: undefined
      }
      rdo_split_worker: {
        Args: { _from: string; _to: string; _wf_id: string; _work_id: string }
        Returns: string
      }
      rdo_sync_changed: { Args: { _pairs: Json }; Returns: undefined }
      rdo_sync_workforce: { Args: { _rdo_id: string }; Returns: undefined }
      rdo_undo_absence: { Args: { _wf_id: string }; Returns: undefined }
      rdo_unsplit_worker: { Args: { _wf_id: string }; Returns: undefined }
      release_integration_transport: {
        Args: { _client_id: string; _collaborator_id: string; _date: string }
        Returns: undefined
      }
      relocate_allocation_client: {
        Args: { _alloc_id: string; _client_id: string }
        Returns: undefined
      }
      reorder_allocations: {
        Args: { _ids: string[]; _orders: number[] }
        Returns: undefined
      }
      schedule_entry_to_work: {
        Args: {
          _entry_id: string
          _pending: boolean
          _sort: number
          _work_id: string
        }
        Returns: string
      }
      schedule_presence_leave: { Args: { _date: string }; Returns: undefined }
      schedule_presence_ping: {
        Args: { _date: string }
        Returns: {
          full_name: string
          user_id: string
        }[]
      }
      set_transport_passenger: {
        Args: {
          _client_id: string
          _collaborator_id: string
          _date: string
          _remove?: boolean
          _trip?: number
          _vs_id: string
        }
        Returns: undefined
      }
      set_vehicle_driver: {
        Args: { _driver_id: string; _vs_id: string }
        Returns: undefined
      }
      set_vehicle_driver_for_client: {
        Args: { _client_id: string; _driver_id: string; _vs_id: string }
        Returns: undefined
      }
      title_case_name: { Args: { _name: string }; Returns: string }
      totvs_agent_check: { Args: { _token: string }; Returns: boolean }
      totvs_agent_done: {
        Args: { _error?: string; _ok: boolean; _token: string }
        Returns: undefined
      }
      totvs_agent_new_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      totvs_agent_poll: { Args: { _token: string }; Returns: Json }
      totvs_apply_sync: { Args: Record<PropertyKey, never>; Returns: Json }
      totvs_cc_info: {
        Args: { _cc: string }
        Returns: {
          cc: string
          client_id: string
          label: string
          work_id: string
        }[]
      }
      totvs_cc_names: {
        Args: { _ccs: string[] }
        Returns: {
          cc: string
          client_id: string
          label: string
          work_id: string
        }[]
      }
      totvs_import_items: {
        Args: {
          _flag?: string
          _only?: string
          _req: string
          _status?: string
          _status_at?: string
        }
        Returns: number
      }
      totvs_item_bought: {
        Args: { _date: string; _item: string; _path: string }
        Returns: boolean
      }
      totvs_norm_number: { Args: { _n: string }; Returns: string }
      totvs_request_refresh: { Args: Record<PropertyKey, never>; Returns: Json }
      totvs_sc_in_hub: {
        Args: { _number: string }
        Returns: {
          id: string
          number: string
          requester_name: string
        }[]
      }
      totvs_sc_without_order: { Args: { _days?: number }; Returns: string[] }
      totvs_seen: { Args: { _req: string }; Returns: undefined }
      transport_add_trip: {
        Args: { _client_id: string; _vs_id: string }
        Returns: number
      }
      transport_park_passengers: {
        Args: { _driver: string; _vs: string }
        Returns: undefined
      }
      transport_remove_trip: {
        Args: { _client_id: string; _trip: number; _vs_id: string }
        Returns: undefined
      }
      transport_restore_passengers: {
        Args: { _date: string; _driver: string; _except: string }
        Returns: undefined
      }
      transport_set_trip_label: {
        Args: {
          _client_id: string
          _label: string
          _trip: number
          _vs_id: string
        }
        Returns: undefined
      }
      unassign_allocation_service: {
        Args: { _alloc_id: string }
        Returns: undefined
      }
      weekend_add_allocation: {
        Args: { _collaborator_id: string; _date: string; _work_id: string }
        Returns: string
      }
      weekend_add_vehicle: {
        Args: {
          _client_id: string
          _date: string
          _driver_id: string
          _vehicle_id: string
        }
        Returns: string
      }
      weekend_remove_allocation: {
        Args: { _alloc_id: string }
        Returns: undefined
      }
    }
    Enums: {
      allocation_source: "base_team" | "copied_previous_day" | "manual"
      app_role:
        | "admin"
        | "programmer"
        | "viewer"
        | "encarregado"
        | "coordenador"
        | "cliente"
      bonus_calculation_type: "daily" | "trip" | "round_trip" | "overnight"
      collaborator_status: "active" | "inactive"
      confirmation_status: "confirmed" | "pending"
      contract_type: "efetivo" | "pj" | "intermitente"
      requirement_type:
        | "training"
        | "certification"
        | "position"
        | "driver_license"
        | "medical_exam"
        | "custom"
      schedule_status: "draft" | "in_progress" | "finalized"
      training_status: "valid" | "expiring" | "expired"
      vehicle_status: "available" | "in_use" | "maintenance" | "inactive"
      work_status: "planned" | "active" | "paused" | "completed" | "cancelled"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      allocation_source: ["base_team", "copied_previous_day", "manual"],
      app_role: [
        "admin",
        "programmer",
        "viewer",
        "encarregado",
        "coordenador",
        "cliente",
      ],
      bonus_calculation_type: ["daily", "trip", "round_trip", "overnight"],
      collaborator_status: ["active", "inactive"],
      confirmation_status: ["confirmed", "pending"],
      contract_type: ["efetivo", "pj", "intermitente"],
      requirement_type: [
        "training",
        "certification",
        "position",
        "driver_license",
        "medical_exam",
        "custom",
      ],
      schedule_status: ["draft", "in_progress", "finalized"],
      training_status: ["valid", "expiring", "expired"],
      vehicle_status: ["available", "in_use", "maintenance", "inactive"],
      work_status: ["planned", "active", "paused", "completed", "cancelled"],
    },
  },
} as const
