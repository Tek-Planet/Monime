import Dexie, { type Table } from 'dexie';
import { APP_ENV, IS_PRODUCTION, SUPABASE_PROJECT_REF } from '@/config/env';

export interface LocalInventoryItem {
  id: string;
  business_id?: string;
  branch_id?: string | null;
  name: string;
  category?: string | null;
  item_type?: 'raw_produce' | 'finished_good' | 'farm_input' | 'retail_product';
  base_unit?: string | null;
  default_grade?: string | null;
  unit_price: number;
  cost_price?: number | null;
  stock_quantity: number;
  min_stock_level?: number | null;
  supplier?: string | null;
  location?: string | null;
  is_active?: boolean;
  updated_at?: string;
}

export interface LocalCustomer {
  id: string;
  business_id?: string;
  branch_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  created_at?: string;
}

export interface LocalSupplier {
  id: string;
  business_id?: string;
  branch_id?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  location?: string | null;
  product_category?: string | null;
  notes?: string | null;
  supplier_type?: 'general' | 'farmer';
  farm_location?: string | null;
  gps_coordinates?: { lat?: number; lng?: number } | null;
  crops_or_products?: string[];
  payout_method?: 'cash' | 'mobile_money' | 'bank' | null;
  mobile_money_number?: string | null;
  mobile_money_network?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
  current_balance?: number;
  advance_balance?: number;
  created_at?: string;
  updated_at?: string;
}

export interface LocalUnitConversion {
  id: string;
  business_id: string;
  inventory_item_id?: string | null;
  unit_name: string;
  base_unit: string;
  conversion_to_base: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LocalProducePurchase {
  id: string;
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  inventory_item_id: string;
  purchase_number: string;
  purchase_date: string;
  quantity: number;
  unit_name: string;
  conversion_factor: number;
  base_quantity: number;
  unit_price: number;
  grade?: string | null;
  deduction_pct: number;
  gross_amount: number;
  advance_deducted: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  payment_method?: string | null;
  expense_id?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  supplier_name?: string;
  item_name?: string;
  base_unit?: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalSupplierPayment {
  id: string;
  user_id?: string;
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  produce_purchase_id?: string | null;
  amount: number;
  payment_date: string;
  payment_method?: string | null;
  reference_number?: string | null;
  notes?: string | null;
  created_at: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalFarmerAdvance {
  id: string;
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  advance_number: string;
  advance_date: string;
  amount: number;
  amount_recovered: number;
  remaining_balance: number;
  disbursement_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'cheque' | 'wallet';
  reference_number?: string | null;
  purpose?: string | null;
  status: 'active' | 'partially_recovered' | 'recovered' | 'voided';
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  supplier_name?: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalPurchasePaymentAllocation {
  id: string;
  business_id: string;
  supplier_id: string;
  produce_purchase_id: string;
  supplier_payment_id?: string | null;
  farmer_advance_id?: string | null;
  allocation_type: 'payment' | 'advance_deduction';
  amount: number;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalProductionBatch {
  id: string;
  business_id: string;
  branch_id?: string | null;
  batch_number: string;
  batch_date: string;
  title: string;
  status: 'completed' | 'cancelled';
  raw_input_cost: number;
  milling_cost: number;
  labor_cost: number;
  fuel_cost: number;
  packaging_cost: number;
  other_cost: number;
  processing_cost: number;
  total_batch_cost: number;
  total_input_qty: number;
  total_output_qty: number;
  yield_pct: number;
  expense_id?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalProductionInput {
  id: string;
  business_id: string;
  batch_id: string;
  inventory_item_id: string;
  quantity: number;
  unit_name: string;
  unit_cost: number;
  total_cost: number;
  created_at: string;
  item_name?: string;
}

export interface LocalProductionOutput {
  id: string;
  business_id: string;
  batch_id: string;
  inventory_item_id: string;
  quantity: number;
  unit_name: string;
  allocated_cost: number;
  unit_cost: number;
  created_at: string;
  item_name?: string;
}

export interface LocalSale {
  id: string;
  user_id?: string;
  business_id: string;
  branch_id?: string | null;
  customer_id?: string | null;
  invoice_id?: string | null;
  sale_date: string;
  total_amount: number;
  payment_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'credit';
  notes?: string | null;
  created_at: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalSaleItem {
  id: string;
  sale_id: string;
  product_id?: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  user_id?: string;
  business_id?: string;
  branch_id?: string | null;
}

export interface LocalExpense {
  id: string;
  user_id?: string;
  business_id: string;
  branch_id?: string | null;
  supplier_id?: string | null;
  description: string;
  amount: number;
  payment_method: string;
  category?: string | null;
  expense_date: string;
  notes?: string | null;
  created_at: string;
  updated_at?: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface LocalAttendance {
  id: string;
  business_id: string;
  branch_id?: string | null;
  user_id: string;
  staff_name: string;
  staff_email?: string | null;
  staff_role?: string | null;
  clock_in_time: string;
  clock_out_time?: string | null;
  total_minutes?: number | null;
  status: 'on_duty' | 'on_break' | 'completed';
  clock_in_device_info?: string | null;
  clock_out_notes?: string | null;
  break_start_time?: string | null;
  break_minutes?: number | null;
  created_at: string;
  updated_at: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface OutboxAction {
  queue_id?: number;
  id: string;
  entity_type:
    | 'sale'
    | 'expense'
    | 'customer'
    | 'inventory_stock'
    | 'attendance'
    | 'inventory'
    | 'supplier'
    | 'invoice'
    | 'produce_purchase'
    | 'supplier_payment'
    | 'unit_conversion'
    | 'farmer_advance'
    | 'produce_settlement'
    | 'production_batch';
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: Record<string, unknown>;
  items_payload?: Record<string, unknown>[];
  created_at: string;
  status: 'pending' | 'syncing' | 'failed' | 'synced';
  retry_count: number;
  last_error?: string;
}

export interface LocalMeta {
  key: string;
  value: unknown;
  updated_at: string;
}

export class MibuksOfflineDB extends Dexie {
  inventory!: Table<LocalInventoryItem, string>;
  customers!: Table<LocalCustomer, string>;
  suppliers!: Table<LocalSupplier, string>;
  sales!: Table<LocalSale, string>;
  sale_items!: Table<LocalSaleItem, string>;
  expenses!: Table<LocalExpense, string>;
  attendance!: Table<LocalAttendance, string>;
  unit_conversions!: Table<LocalUnitConversion, string>;
  produce_purchases!: Table<LocalProducePurchase, string>;
  supplier_payments!: Table<LocalSupplierPayment, string>;
  farmer_advances!: Table<LocalFarmerAdvance, string>;
  purchase_payment_allocations!: Table<LocalPurchasePaymentAllocation, string>;
  production_batches!: Table<LocalProductionBatch, string>;
  production_inputs!: Table<LocalProductionInput, string>;
  production_outputs!: Table<LocalProductionOutput, string>;
  outbox!: Table<OutboxAction, number>;
  meta!: Table<LocalMeta, string>;

  constructor() {
    const dbName = IS_PRODUCTION
      ? 'MibuksOfflineDB'
      : `MibuksOfflineDB_${SUPABASE_PROJECT_REF || APP_ENV}`;
    super(dbName);

    this.version(1).stores({
      inventory: 'id, business_id, branch_id, name, category, is_active, updated_at',
      customers: 'id, business_id, branch_id, name, phone',
      suppliers: 'id, business_id, name',
      sales: 'id, business_id, branch_id, customer_id, sale_date, created_at, is_offline, synced',
      sale_items: 'id, sale_id, product_id, product_name',
      expenses: 'id, business_id, branch_id, supplier_id, expense_date, created_at, is_offline, synced',
      outbox: '++queue_id, id, entity_type, action, status, created_at, retry_count',
      meta: 'key, updated_at',
    });

    this.version(2).stores({
      attendance: 'id, business_id, branch_id, user_id, status, clock_in_time, created_at, is_offline, synced',
    });

    this.version(3).stores({
      suppliers: 'id, business_id, branch_id, name, supplier_type',
      unit_conversions: 'id, business_id, inventory_item_id, unit_name, is_active',
      produce_purchases: 'id, business_id, branch_id, supplier_id, inventory_item_id, purchase_date, payment_status, created_at, is_offline, synced',
      supplier_payments: 'id, business_id, branch_id, supplier_id, produce_purchase_id, payment_date, created_at, is_offline, synced',
    });

    this.version(4).stores({
      farmer_advances: 'id, business_id, branch_id, supplier_id, advance_date, status, created_at, is_offline, synced',
      purchase_payment_allocations: 'id, business_id, supplier_id, produce_purchase_id, supplier_payment_id, farmer_advance_id, allocation_type, created_at, is_offline, synced',
    });

    this.version(5).stores({
      production_batches: 'id, business_id, branch_id, batch_number, batch_date, status, created_at, is_offline, synced',
      production_inputs: 'id, business_id, batch_id, inventory_item_id',
      production_outputs: 'id, business_id, batch_id, inventory_item_id',
    });
  }
}

export const offlineDb = new MibuksOfflineDB();
