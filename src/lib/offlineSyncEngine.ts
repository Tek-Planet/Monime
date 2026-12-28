import { supabase } from '@/integrations/supabase/client';
import { 
  offlineDb, 
  type LocalInventoryItem, 
  type LocalCustomer, 
  type LocalSupplier, 
  type LocalUnitConversion,
  type LocalProducePurchase,
  type LocalFarmerAdvance,
  type LocalPurchasePaymentAllocation,
  type LocalProductionBatch,
  type LocalProductionInput,
  type LocalProductionOutput,
  type LocalSale, 
  type LocalSaleItem, 
  type LocalExpense, 
  type OutboxAction 
} from './offlineDb';

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// -------------------------------------------------------------
// Read Cache Syncing (Remote -> Local)
// -------------------------------------------------------------

export async function cacheInventoryItems(items: LocalInventoryItem[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.inventory.bulkPut(items);
    await offlineDb.meta.put({ key: 'inventory_last_cached', value: new Date().toISOString(), updated_at: new Date().toISOString() });
  } catch (err) {
    console.warn('Failed to cache inventory items in Dexie:', err);
  }
}

export async function cacheCustomers(items: LocalCustomer[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.customers.bulkPut(items);
    await offlineDb.meta.put({ key: 'customers_last_cached', value: new Date().toISOString(), updated_at: new Date().toISOString() });
  } catch (err) {
    console.warn('Failed to cache customers in Dexie:', err);
  }
}

export async function cacheSuppliers(items: LocalSupplier[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.suppliers.bulkPut(items);
  } catch (err) {
    console.warn('Failed to cache suppliers in Dexie:', err);
  }
}

export async function cacheSales(items: LocalSale[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.sales.bulkPut(items.map(s => ({ ...s, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache sales in Dexie:', err);
  }
}

export async function cacheExpenses(items: LocalExpense[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.expenses.bulkPut(items.map(e => ({ ...e, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache expenses in Dexie:', err);
  }
}

export async function cacheAttendance(items: any[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.attendance.bulkPut(items.map(a => ({ ...a, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache attendance in Dexie:', err);
  }
}

export async function cacheUnitConversions(items: LocalUnitConversion[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.unit_conversions.bulkPut(items);
  } catch (err) {
    console.warn('Failed to cache unit conversions in Dexie:', err);
  }
}

export async function cacheProducePurchases(items: LocalProducePurchase[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.produce_purchases.bulkPut(items.map(p => ({ ...p, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache produce purchases in Dexie:', err);
  }
}

export async function cacheFarmerAdvances(items: LocalFarmerAdvance[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.farmer_advances.bulkPut(items.map(a => ({ ...a, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache farmer advances in Dexie:', err);
  }
}

export async function cachePaymentAllocations(items: LocalPurchasePaymentAllocation[]): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await offlineDb.purchase_payment_allocations.bulkPut(items.map(a => ({ ...a, synced: true, is_offline: false })));
  } catch (err) {
    console.warn('Failed to cache payment allocations in Dexie:', err);
  }
}

export async function cacheProductionBatches(
  batches: LocalProductionBatch[],
  inputs: LocalProductionInput[] = [],
  outputs: LocalProductionOutput[] = []
): Promise<void> {
  try {
    if (batches.length > 0) {
      await offlineDb.production_batches.bulkPut(batches.map((b) => ({ ...b, synced: true, is_offline: false })));
    }
    if (inputs.length > 0) {
      await offlineDb.production_inputs.bulkPut(inputs);
    }
    if (outputs.length > 0) {
      await offlineDb.production_outputs.bulkPut(outputs);
    }
  } catch (err) {
    console.warn('Failed to cache production batches in Dexie:', err);
  }
}

export interface OfflineAttendanceInput {
  business_id: string;
  branch_id?: string | null;
  user_id: string;
  staff_name: string;
  staff_email?: string | null;
  staff_role?: string | null;
  device_info?: string | null;
  notes?: string | null;
}

export async function recordOfflineClockIn(input: OfflineAttendanceInput): Promise<any> {
  const recordId = generateUUID();
  const now = new Date().toISOString();

  const attendanceRow = {
    id: recordId,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    user_id: input.user_id,
    staff_name: input.staff_name,
    staff_email: input.staff_email || null,
    staff_role: input.staff_role || 'staff',
    clock_in_time: now,
    status: 'on_duty' as const,
    clock_in_device_info: input.device_info || 'Offline Web Session',
    created_at: now,
    updated_at: now,
    is_offline: true,
    synced: false,
  };

  await offlineDb.attendance.put(attendanceRow);

  await offlineDb.outbox.add({
    id: recordId,
    entity_type: 'attendance',
    action: 'INSERT',
    payload: attendanceRow,
    created_at: now,
    status: 'pending',
    retry_count: 0,
  });

  return attendanceRow;
}

export async function recordOfflineClockOut(recordId: string, notes?: string | null): Promise<void> {
  const now = new Date().toISOString();
  const existing = await offlineDb.attendance.get(recordId);

  let totalMinutes = 0;
  if (existing?.clock_in_time) {
    const startMs = new Date(existing.clock_in_time).getTime();
    const endMs = new Date(now).getTime();
    totalMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
  }

  const updatedRow = {
    clock_out_time: now,
    status: 'completed' as const,
    clock_out_notes: notes || null,
    total_minutes: totalMinutes,
    updated_at: now,
    synced: false,
  };

  await offlineDb.attendance.update(recordId, updatedRow);

  await offlineDb.outbox.add({
    id: recordId,
    entity_type: 'attendance',
    action: 'UPDATE',
    payload: { id: recordId, ...updatedRow },
    created_at: now,
    status: 'pending',
    retry_count: 0,
  });
}

// -------------------------------------------------------------
// Offline Queue Operations (Local Write -> Outbox)
// -------------------------------------------------------------

export interface OfflineSaleInput {
  user_id: string;
  business_id: string;
  branch_id?: string | null;
  customer_id?: string | null;
  invoice_id?: string | null;
  sale_date?: string;
  total_amount: number;
  payment_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'credit';
  notes?: string | null;
  items?: Array<{
    product_id?: string;
    product_name: string;
    quantity: number;
    unit_price: number;
  }>;
}

export async function recordOfflineSale(input: OfflineSaleInput): Promise<LocalSale> {
  const saleId = generateUUID();
  const now = new Date().toISOString();
  const saleDate = input.sale_date || now.split('T')[0];

  const localSale: LocalSale = {
    id: saleId,
    user_id: input.user_id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    customer_id: input.customer_id || null,
    invoice_id: input.invoice_id || null,
    sale_date: saleDate,
    total_amount: input.total_amount,
    payment_method: input.payment_method,
    notes: input.notes || null,
    created_at: now,
    is_offline: true,
    synced: false,
  };

  const saleItems: LocalSaleItem[] = (input.items || []).map(item => ({
    id: generateUUID(),
    sale_id: saleId,
    product_id: item.product_id || null,
    product_name: item.product_name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    total_price: item.quantity * item.unit_price,
    user_id: input.user_id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
  }));

  // Perform transactional write to local Dexie tables
  await offlineDb.transaction('rw', [offlineDb.sales, offlineDb.sale_items, offlineDb.inventory, offlineDb.outbox], async () => {
    // 1. Save local sale
    await offlineDb.sales.put(localSale);

    // 2. Save local sale items
    if (saleItems.length > 0) {
      await offlineDb.sale_items.bulkPut(saleItems);

      // 3. Deduct stock locally in Dexie inventory
      for (const item of saleItems) {
        if (item.product_id) {
          const invItem = await offlineDb.inventory.get(item.product_id);
          if (invItem) {
            const newQty = Math.max(0, (invItem.stock_quantity || 0) - item.quantity);
            await offlineDb.inventory.update(item.product_id, { stock_quantity: newQty });
          }
        }
      }
    }

    // 4. Enqueue into Outbox
    await offlineDb.outbox.add({
      id: saleId,
      entity_type: 'sale',
      action: 'INSERT',
      payload: localSale,
      items_payload: saleItems,
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return localSale;
}

export interface OfflineExpenseInput {
  user_id: string;
  business_id: string;
  branch_id?: string | null;
  supplier_id?: string | null;
  description: string;
  amount: number;
  payment_method: string;
  category?: string | null;
  expense_date?: string;
  notes?: string | null;
}

export async function recordOfflineExpense(input: OfflineExpenseInput): Promise<LocalExpense> {
  const expenseId = generateUUID();
  const now = new Date().toISOString();
  const expenseDate = input.expense_date || now.split('T')[0];

  const localExpense: LocalExpense = {
    id: expenseId,
    user_id: input.user_id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    supplier_id: input.supplier_id || null,
    description: input.description,
    amount: input.amount,
    payment_method: input.payment_method,
    category: input.category || null,
    expense_date: expenseDate,
    notes: input.notes || null,
    created_at: now,
    updated_at: now,
    is_offline: true,
    synced: false,
  };

  await offlineDb.transaction('rw', [offlineDb.expenses, offlineDb.outbox], async () => {
    await offlineDb.expenses.put(localExpense);

    await offlineDb.outbox.add({
      id: expenseId,
      entity_type: 'expense',
      action: 'INSERT',
      payload: localExpense,
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return localExpense;
}

export interface OfflineCustomerInput {
  user_id: string;
  business_id: string;
  branch_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
}

export async function recordOfflineCustomer(input: OfflineCustomerInput): Promise<LocalCustomer> {
  const customerId = generateUUID();
  const now = new Date().toISOString();

  const localCustomer: LocalCustomer = {
    id: customerId,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    name: input.name,
    email: input.email || null,
    phone: input.phone || null,
    created_at: now,
  };

  await offlineDb.transaction('rw', [offlineDb.customers, offlineDb.outbox], async () => {
    await offlineDb.customers.put(localCustomer);

    await offlineDb.outbox.add({
      id: customerId,
      entity_type: 'customer',
      action: 'INSERT',
      payload: {
        id: customerId,
        user_id: input.user_id,
        business_id: input.business_id,
        branch_id: input.branch_id || null,
        name: input.name,
        email: input.email || null,
        phone: input.phone || null,
      },
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return localCustomer;
}

export async function withNetworkTimeout<T>(
  promise: Promise<T>,
  ms = 3500,
  timeoutMsg = 'Network operation timed out'
): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMsg)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

export interface OfflineInventoryInput {
  business_id: string;
  branch_id?: string | null;
  user_id?: string;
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
}

export async function recordOfflineInventory(input: OfflineInventoryInput): Promise<LocalInventoryItem> {
  const id = generateUUID();
  const now = new Date().toISOString();

  const localItem: LocalInventoryItem = {
    id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    name: input.name,
    category: input.category || null,
    item_type: input.item_type || 'retail_product',
    base_unit: input.base_unit || 'unit',
    default_grade: input.default_grade || null,
    unit_price: input.unit_price,
    cost_price: input.cost_price || null,
    stock_quantity: input.stock_quantity,
    min_stock_level: input.min_stock_level || null,
    supplier: input.supplier || null,
    location: input.location || null,
    is_active: input.is_active ?? true,
    updated_at: now,
  };

  await offlineDb.transaction('rw', [offlineDb.inventory, offlineDb.outbox], async () => {
    await offlineDb.inventory.put(localItem);

    await offlineDb.outbox.add({
      id,
      entity_type: 'inventory',
      action: 'INSERT',
      payload: {
        id,
        business_id: input.business_id,
        branch_id: input.branch_id || null,
        user_id: input.user_id || '',
        name: input.name,
        category: input.category || null,
        item_type: input.item_type || 'retail_product',
        base_unit: input.base_unit || 'unit',
        default_grade: input.default_grade || null,
        unit_price: input.unit_price,
        cost_price: input.cost_price || null,
        stock_quantity: input.stock_quantity,
        min_stock_level: input.min_stock_level || null,
        supplier: input.supplier || null,
        location: input.location || null,
        is_active: input.is_active ?? true,
        created_at: now,
        updated_at: now,
      },
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return localItem;
}

export async function recordOfflineStockAdjustment(
  id: string,
  newQuantity: number,
  type?: 'add' | 'subtract',
  quantityChange?: number
): Promise<void> {
  const now = new Date().toISOString();
  await offlineDb.transaction('rw', [offlineDb.inventory, offlineDb.outbox], async () => {
    await offlineDb.inventory.update(id, { stock_quantity: newQuantity, updated_at: now });
    await offlineDb.outbox.add({
      id: generateUUID(),
      entity_type: 'inventory_stock',
      action: 'UPDATE',
      payload: { id, newQuantity, type, quantityChange },
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });
}

export interface OfflineSupplierInput {
  business_id: string;
  branch_id?: string | null;
  user_id?: string;
  name: string;
  phone?: string | null;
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
}

export async function recordOfflineSupplier(input: OfflineSupplierInput): Promise<LocalSupplier> {
  const id = generateUUID();
  const now = new Date().toISOString();

  const localSupplier: LocalSupplier = {
    id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    name: input.name,
    phone: input.phone || null,
    email: null,
    location: input.location || null,
    product_category: input.product_category || null,
    notes: input.notes || null,
    supplier_type: input.supplier_type || 'general',
    farm_location: input.farm_location || null,
    gps_coordinates: input.gps_coordinates || null,
    crops_or_products: input.crops_or_products || [],
    payout_method: input.payout_method || null,
    mobile_money_number: input.mobile_money_number || null,
    mobile_money_network: input.mobile_money_network || null,
    bank_name: input.bank_name || null,
    account_number: input.account_number || null,
    account_name: input.account_name || null,
    current_balance: 0,
    advance_balance: 0,
    created_at: now,
    updated_at: now,
  };

  await offlineDb.transaction('rw', [offlineDb.suppliers, offlineDb.outbox], async () => {
    await offlineDb.suppliers.put(localSupplier);

    await offlineDb.outbox.add({
      id,
      entity_type: 'supplier',
      action: 'INSERT',
      payload: {
        id,
        business_id: input.business_id,
        branch_id: input.branch_id || null,
        user_id: input.user_id || '',
        name: input.name,
        phone: input.phone || null,
        location: input.location || null,
        product_category: input.product_category || null,
        notes: input.notes || null,
        supplier_type: input.supplier_type || 'general',
        farm_location: input.farm_location || null,
        gps_coordinates: input.gps_coordinates || null,
        crops_or_products: input.crops_or_products || [],
        payout_method: input.payout_method || null,
        mobile_money_number: input.mobile_money_number || null,
        mobile_money_network: input.mobile_money_network || null,
        bank_name: input.bank_name || null,
        account_number: input.account_number || null,
        account_name: input.account_name || null,
        created_at: now,
        updated_at: now,
      },
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return localSupplier;
}

export interface OfflineProducePurchaseInput {
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  inventory_item_id: string;
  purchase_date?: string;
  quantity: number;
  unit_name: string;
  conversion_factor: number;
  unit_price: number;
  grade?: string | null;
  deduction_pct?: number;
  advance_deducted?: number;
  amount_paid?: number;
  payment_method?: string | null;
  notes?: string | null;
  record_expense?: boolean;
  supplier_name?: string;
  item_name?: string;
  base_unit?: string;
}

export async function recordOfflineProducePurchase(
  input: OfflineProducePurchaseInput
): Promise<LocalProducePurchase> {
  const id = generateUUID();
  const now = new Date().toISOString();
  const purchaseDate = input.purchase_date || now.split('T')[0];
  const purchaseNumber = `PP-${purchaseDate.replace(/-/g, '')}-${id.slice(0, 5).toUpperCase()}`;

  const conversionFactor = Math.max(0.0001, Number(input.conversion_factor) || 1);
  const deductionPct = Math.min(100, Math.max(0, Number(input.deduction_pct) || 0));
  const baseQty = Math.round(input.quantity * conversionFactor * 10000) / 10000;
  const effectiveQty = input.quantity * (1 - deductionPct / 100);
  const grossAmount = Math.round(effectiveQty * input.unit_price * 100) / 100;

  const existingSupplier = await offlineDb.suppliers.get(input.supplier_id);
  const availableAdvance = Math.max(0, Number(existingSupplier?.advance_balance) || 0);
  const advanceDeducted = Math.min(
    Math.max(0, Number(input.advance_deducted) || 0),
    availableAdvance,
    grossAmount
  );
  const netPayable = Math.max(0, Math.round((grossAmount - advanceDeducted) * 100) / 100);
  const amountPaid = Math.min(Math.max(0, Number(input.amount_paid) || 0), netPayable);
  const balanceDue = Math.max(0, Math.round((netPayable - amountPaid) * 100) / 100);
  const paymentStatus: 'unpaid' | 'partial' | 'paid' =
    balanceDue === 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

  const localPurchase: LocalProducePurchase = {
    id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    supplier_id: input.supplier_id,
    inventory_item_id: input.inventory_item_id,
    purchase_number: purchaseNumber,
    purchase_date: purchaseDate,
    quantity: input.quantity,
    unit_name: input.unit_name,
    conversion_factor: conversionFactor,
    base_quantity: baseQty,
    unit_price: input.unit_price,
    grade: input.grade || null,
    deduction_pct: deductionPct,
    gross_amount: grossAmount,
    advance_deducted: advanceDeducted,
    net_payable: netPayable,
    amount_paid: amountPaid,
    balance_due: balanceDue,
    payment_status: paymentStatus,
    payment_method: input.payment_method || (amountPaid > 0 ? 'cash' : 'credit'),
    expense_id: null,
    notes: input.notes || null,
    created_at: now,
    updated_at: now,
    supplier_name: input.supplier_name,
    item_name: input.item_name,
    base_unit: input.base_unit,
    is_offline: true,
    synced: false,
  };

  await offlineDb.transaction(
    'rw',
    [offlineDb.produce_purchases, offlineDb.inventory, offlineDb.suppliers, offlineDb.outbox],
    async () => {
      await offlineDb.produce_purchases.put(localPurchase);

      // Update local inventory stock & weighted-average cost
      const invItem = await offlineDb.inventory.get(input.inventory_item_id);
      if (invItem) {
        const oldStock = Math.max(0, Number(invItem.stock_quantity) || 0);
        const oldCost = Math.max(0, Number(invItem.cost_price) || 0);
        const newStock = oldStock + baseQty;
        const newCost =
          newStock > 0
            ? Math.round(((oldStock * oldCost + grossAmount) / newStock) * 100) / 100
            : Math.round((grossAmount / Math.max(0.0001, baseQty)) * 100) / 100;
        await offlineDb.inventory.update(input.inventory_item_id, {
          stock_quantity: newStock,
          cost_price: newCost,
          updated_at: now,
        });
      }

      // Update local supplier balance & advance_balance
      if (existingSupplier) {
        await offlineDb.suppliers.update(input.supplier_id, {
          current_balance: Math.max(0, (Number(existingSupplier.current_balance) || 0) + balanceDue),
          advance_balance: Math.max(0, availableAdvance - advanceDeducted),
          updated_at: now,
        });
      }

      await offlineDb.outbox.add({
        id,
        entity_type: 'produce_purchase',
        action: 'INSERT',
        payload: {
          ...localPurchase,
          record_expense: Boolean(input.record_expense),
        },
        created_at: now,
        status: 'pending',
        retry_count: 0,
      });
    }
  );

  return localPurchase;
}

export interface OfflineFarmerAdvanceInput {
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  supplier_name?: string;
  amount: number;
  advance_date?: string;
  disbursement_method?: 'cash' | 'mobile_money' | 'bank_transfer' | 'cheque' | 'wallet';
  reference_number?: string | null;
  purpose?: string | null;
  notes?: string | null;
}

export async function recordOfflineFarmerAdvance(
  input: OfflineFarmerAdvanceInput
): Promise<LocalFarmerAdvance> {
  const id = generateUUID();
  const now = new Date().toISOString();
  const advanceDate = input.advance_date || now.split('T')[0];
  const advanceNumber = `ADV-${advanceDate.replace(/-/g, '')}-${id.slice(0, 5).toUpperCase()}`;
  const amount = Math.round(Math.max(0, Number(input.amount) || 0) * 100) / 100;

  const localAdvance: LocalFarmerAdvance = {
    id,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    supplier_id: input.supplier_id,
    advance_number: advanceNumber,
    advance_date: advanceDate,
    amount,
    amount_recovered: 0,
    remaining_balance: amount,
    disbursement_method: input.disbursement_method || 'cash',
    reference_number: input.reference_number || null,
    purpose: input.purpose || null,
    status: 'active',
    notes: input.notes || null,
    created_at: now,
    updated_at: now,
    supplier_name: input.supplier_name,
    is_offline: true,
    synced: false,
  };

  await offlineDb.transaction(
    'rw',
    [offlineDb.farmer_advances, offlineDb.suppliers, offlineDb.outbox],
    async () => {
      await offlineDb.farmer_advances.put(localAdvance);
      const supplier = await offlineDb.suppliers.get(input.supplier_id);
      if (supplier) {
        await offlineDb.suppliers.update(input.supplier_id, {
          advance_balance: Math.round(((Number(supplier.advance_balance) || 0) + amount) * 100) / 100,
          updated_at: now,
        });
      }
      await offlineDb.outbox.add({
        id,
        entity_type: 'farmer_advance',
        action: 'INSERT',
        payload: { ...localAdvance },
        created_at: now,
        status: 'pending',
        retry_count: 0,
      });
    }
  );

  return localAdvance;
}

export interface SettlementAllocationInput {
  produce_purchase_id: string;
  amount: number;
}

export interface OfflineProduceSettlementInput {
  business_id: string;
  branch_id?: string | null;
  supplier_id: string;
  payment_date?: string;
  payment_amount: number;
  advance_amount?: number;
  payment_method?: string;
  reference_number?: string | null;
  notes?: string | null;
  allocations?: SettlementAllocationInput[] | null;
}

export async function recordOfflineProduceSettlement(
  input: OfflineProduceSettlementInput
): Promise<{
  payment_id: string;
  cash_applied: number;
  advance_applied: number;
  total_applied: number;
  purchases_updated: number;
  is_offline: true;
}> {
  const paymentId = generateUUID();
  const now = new Date().toISOString();
  const paymentDate = input.payment_date || now.split('T')[0];

  let cashApplied = 0;
  let advanceApplied = 0;
  let purchasesUpdated = 0;

  await offlineDb.transaction(
    'rw',
    [
      offlineDb.produce_purchases,
      offlineDb.suppliers,
      offlineDb.supplier_payments,
      offlineDb.farmer_advances,
      offlineDb.purchase_payment_allocations,
      offlineDb.outbox,
    ],
    async () => {
      const supplier = await offlineDb.suppliers.get(input.supplier_id);
      let advRemaining = Math.min(
        Math.max(0, Number(input.advance_amount) || 0),
        Math.max(0, Number(supplier?.advance_balance) || 0)
      );
      let cashRemaining = Math.max(0, Number(input.payment_amount) || 0);

      let targetRows: SettlementAllocationInput[] = [];
      if (input.allocations && input.allocations.length > 0) {
        targetRows = input.allocations;
      } else {
        const unpaid = await offlineDb.produce_purchases
          .where('supplier_id')
          .equals(input.supplier_id)
          .toArray();
        targetRows = unpaid
          .filter((p) => p.business_id === input.business_id && p.balance_due > 0)
          .sort((a, b) => (a.purchase_date || '').localeCompare(b.purchase_date || '') || a.created_at.localeCompare(b.created_at))
          .map((p) => ({ produce_purchase_id: p.id, amount: p.balance_due }));
      }

      const singlePurchaseId = targetRows.length === 1 ? targetRows[0].produce_purchase_id : null;

      for (const target of targetRows) {
        if (advRemaining + cashRemaining <= 0) break;
        const purchase = await offlineDb.produce_purchases.get(target.produce_purchase_id);
        if (!purchase || purchase.balance_due <= 0 || target.amount <= 0) continue;

        const applyTotal = Math.min(target.amount, purchase.balance_due, advRemaining + cashRemaining);
        const applyAdv = Math.min(advRemaining, applyTotal);
        const applyCash = Math.min(cashRemaining, Math.max(0, applyTotal - applyAdv));

        if (applyAdv > 0) {
          let advLeft = applyAdv;
          const activeAdvs = (
            await offlineDb.farmer_advances.where('supplier_id').equals(input.supplier_id).toArray()
          )
            .filter(
              (a) =>
                a.business_id === input.business_id &&
                (a.status === 'active' || a.status === 'partially_recovered') &&
                a.remaining_balance > 0
            )
            .sort((a, b) => (a.advance_date || '').localeCompare(b.advance_date || ''));

          for (const adv of activeAdvs) {
            if (advLeft <= 0) break;
            const take = Math.min(adv.remaining_balance, advLeft);
            const newRem = Math.max(0, Math.round((adv.remaining_balance - take) * 100) / 100);
            await offlineDb.farmer_advances.update(adv.id, {
              amount_recovered: Math.round((adv.amount_recovered + take) * 100) / 100,
              remaining_balance: newRem,
              status: newRem === 0 ? 'recovered' : 'partially_recovered',
              updated_at: now,
            });
            await offlineDb.purchase_payment_allocations.put({
              id: generateUUID(),
              business_id: input.business_id,
              supplier_id: input.supplier_id,
              produce_purchase_id: purchase.id,
              farmer_advance_id: adv.id,
              allocation_type: 'advance_deduction',
              amount: take,
              notes: `Advance ${adv.advance_number} applied (offline)`,
              created_at: now,
              is_offline: true,
              synced: false,
            });
            advLeft = Math.max(0, Math.round((advLeft - take) * 100) / 100);
          }

          if (advLeft > 0) {
            await offlineDb.purchase_payment_allocations.put({
              id: generateUUID(),
              business_id: input.business_id,
              supplier_id: input.supplier_id,
              produce_purchase_id: purchase.id,
              farmer_advance_id: null,
              allocation_type: 'advance_deduction',
              amount: advLeft,
              notes: 'Advance balance applied (offline)',
              created_at: now,
              is_offline: true,
              synced: false,
            });
          }
        }

        if (applyCash > 0) {
          await offlineDb.purchase_payment_allocations.put({
            id: generateUUID(),
            business_id: input.business_id,
            supplier_id: input.supplier_id,
            produce_purchase_id: purchase.id,
            supplier_payment_id: paymentId,
            allocation_type: 'payment',
            amount: applyCash,
            notes: input.notes || null,
            created_at: now,
            is_offline: true,
            synced: false,
          });
        }

        const newAdvDeducted = Math.round((purchase.advance_deducted + applyAdv) * 100) / 100;
        const newPaid = Math.round((purchase.amount_paid + applyCash) * 100) / 100;
        const newBalance = Math.max(0, Math.round((purchase.balance_due - applyAdv - applyCash) * 100) / 100);
        await offlineDb.produce_purchases.update(purchase.id, {
          advance_deducted: newAdvDeducted,
          net_payable: Math.max(0, Math.round((purchase.gross_amount - newAdvDeducted) * 100) / 100),
          amount_paid: newPaid,
          balance_due: newBalance,
          payment_status: newBalance === 0 ? 'paid' : newPaid > 0 || newAdvDeducted > 0 ? 'partial' : 'unpaid',
          updated_at: now,
        });

        advRemaining = Math.max(0, Math.round((advRemaining - applyAdv) * 100) / 100);
        cashRemaining = Math.max(0, Math.round((cashRemaining - applyCash) * 100) / 100);
        advanceApplied = Math.round((advanceApplied + applyAdv) * 100) / 100;
        cashApplied = Math.round((cashApplied + applyCash) * 100) / 100;
        purchasesUpdated++;
      }

      if (cashApplied > 0) {
        await offlineDb.supplier_payments.put({
          id: paymentId,
          business_id: input.business_id,
          branch_id: input.branch_id || null,
          supplier_id: input.supplier_id,
          produce_purchase_id: singlePurchaseId,
          amount: cashApplied,
          payment_date: paymentDate,
          payment_method: input.payment_method || 'cash',
          reference_number: input.reference_number || null,
          notes: input.notes || null,
          created_at: now,
          is_offline: true,
          synced: false,
        });
      }

      if (supplier) {
        await offlineDb.suppliers.update(input.supplier_id, {
          advance_balance: Math.max(0, Math.round(((Number(supplier.advance_balance) || 0) - advanceApplied) * 100) / 100),
          current_balance: Math.max(
            0,
            Math.round(((Number(supplier.current_balance) || 0) - advanceApplied - cashApplied) * 100) / 100
          ),
          updated_at: now,
        });
      }

      await offlineDb.outbox.add({
        id: paymentId,
        entity_type: 'produce_settlement',
        action: 'INSERT',
        payload: {
          payment_id: paymentId,
          business_id: input.business_id,
          branch_id: input.branch_id || null,
          supplier_id: input.supplier_id,
          payment_date: paymentDate,
          payment_amount: cashApplied,
          advance_amount: advanceApplied,
          payment_method: input.payment_method || 'cash',
          reference_number: input.reference_number || null,
          notes: input.notes || null,
          allocations: input.allocations || null,
        },
        created_at: now,
        status: 'pending',
        retry_count: 0,
      });
    }
  );

  return {
    payment_id: paymentId,
    cash_applied: cashApplied,
    advance_applied: advanceApplied,
    total_applied: Math.round((cashApplied + advanceApplied) * 100) / 100,
    purchases_updated: purchasesUpdated,
    is_offline: true,
  };
}

export interface OfflineProductionBatchInputItem {
  inventory_item_id: string;
  item_name?: string;
  quantity: number;
  unit_name: string;
  unit_cost?: number;
}

export interface OfflineProductionBatchOutputItem {
  inventory_item_id: string;
  item_name?: string;
  quantity: number;
  unit_name: string;
}

export interface OfflineProductionBatchInput {
  business_id: string;
  branch_id?: string | null;
  title: string;
  batch_date?: string;
  inputs: OfflineProductionBatchInputItem[];
  outputs: OfflineProductionBatchOutputItem[];
  milling_cost?: number;
  labor_cost?: number;
  fuel_cost?: number;
  packaging_cost?: number;
  other_cost?: number;
  record_expense?: boolean;
  expense_payment_method?: string;
  notes?: string | null;
}

export async function recordOfflineProductionBatch(
  input: OfflineProductionBatchInput
): Promise<{
  batch: LocalProductionBatch;
  inputs: LocalProductionInput[];
  outputs: LocalProductionOutput[];
}> {
  const batchId = generateUUID();
  const now = new Date().toISOString();
  const batchDate = input.batch_date || now.split('T')[0];
  const datePart = batchDate.replace(/-/g, '').slice(2);
  const batchNumber = `BAT-${datePart}-${batchId.slice(0, 5).toUpperCase()}`;

  const milling = Math.max(0, Number(input.milling_cost) || 0);
  const labor = Math.max(0, Number(input.labor_cost) || 0);
  const fuel = Math.max(0, Number(input.fuel_cost) || 0);
  const packaging = Math.max(0, Number(input.packaging_cost) || 0);
  const other = Math.max(0, Number(input.other_cost) || 0);
  const processingCost = Math.round((milling + labor + fuel + packaging + other) * 100) / 100;

  let rawInputCost = 0;
  let totalInputQty = 0;
  const localInputs: LocalProductionInput[] = [];

  for (const inp of input.inputs) {
    const existing = await offlineDb.inventory.get(inp.inventory_item_id);
    const unitCost =
      inp.unit_cost !== undefined && inp.unit_cost > 0
        ? inp.unit_cost
        : Number(existing?.cost_price) || 0;
    const qty = Number(inp.quantity) || 0;
    const lineCost = Math.round(qty * unitCost * 100) / 100;
    rawInputCost += lineCost;
    totalInputQty += qty;

    localInputs.push({
      id: generateUUID(),
      business_id: input.business_id,
      batch_id: batchId,
      inventory_item_id: inp.inventory_item_id,
      quantity: qty,
      unit_name: inp.unit_name || existing?.base_unit || 'kg',
      unit_cost: unitCost,
      total_cost: lineCost,
      created_at: now,
      item_name: inp.item_name || existing?.name,
    });

    if (existing) {
      await offlineDb.inventory.update(inp.inventory_item_id, {
        stock_quantity: Math.max(0, (Number(existing.stock_quantity) || 0) - qty),
        updated_at: now,
      });
    }
  }

  rawInputCost = Math.round(rawInputCost * 100) / 100;
  const totalBatchCost = Math.round((rawInputCost + processingCost) * 100) / 100;
  const totalOutputQty = input.outputs.reduce((s, o) => s + (Number(o.quantity) || 0), 0);
  const yieldPct = totalInputQty > 0 ? Math.round((totalOutputQty / totalInputQty) * 10000) / 100 : 0;

  const localOutputs: LocalProductionOutput[] = [];
  let allocatedSum = 0;

  for (let i = 0; i < input.outputs.length; i++) {
    const out = input.outputs[i];
    const existing = await offlineDb.inventory.get(out.inventory_item_id);
    const qty = Number(out.quantity) || 0;
    const allocatedCost =
      i === input.outputs.length - 1
        ? Math.max(0, Math.round((totalBatchCost - allocatedSum) * 100) / 100)
        : totalOutputQty > 0
          ? Math.round(totalBatchCost * (qty / totalOutputQty) * 100) / 100
          : 0;
    allocatedSum += allocatedCost;
    const unitCost = qty > 0 ? Math.round((allocatedCost / qty) * 10000) / 10000 : 0;

    localOutputs.push({
      id: generateUUID(),
      business_id: input.business_id,
      batch_id: batchId,
      inventory_item_id: out.inventory_item_id,
      quantity: qty,
      unit_name: out.unit_name || existing?.base_unit || 'kg',
      allocated_cost: allocatedCost,
      unit_cost: unitCost,
      created_at: now,
      item_name: out.item_name || existing?.name,
    });

    if (existing) {
      const oldQty = Math.max(0, Number(existing.stock_quantity) || 0);
      const oldCost = Number(existing.cost_price) || 0;
      const newQty = oldQty + qty;
      const newAvgCost = newQty > 0 ? Math.round(((oldQty * oldCost + allocatedCost) / newQty) * 100) / 100 : unitCost;
      await offlineDb.inventory.update(out.inventory_item_id, {
        stock_quantity: newQty,
        cost_price: newAvgCost,
        updated_at: now,
      });
    }
  }

  const batch: LocalProductionBatch = {
    id: batchId,
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    batch_number: batchNumber,
    batch_date: batchDate,
    title: input.title.trim(),
    status: 'completed',
    raw_input_cost: rawInputCost,
    milling_cost: milling,
    labor_cost: labor,
    fuel_cost: fuel,
    packaging_cost: packaging,
    other_cost: other,
    processing_cost: processingCost,
    total_batch_cost: totalBatchCost,
    total_input_qty: totalInputQty,
    total_output_qty: totalOutputQty,
    yield_pct: yieldPct,
    expense_id: null,
    notes: input.notes || null,
    created_by: null,
    created_at: now,
    updated_at: now,
    is_offline: true,
    synced: false,
  };

  await offlineDb.production_batches.put(batch);
  await offlineDb.production_inputs.bulkPut(localInputs);
  await offlineDb.production_outputs.bulkPut(localOutputs);

  await offlineDb.outbox.add({
    id: batchId,
    entity_type: 'production_batch',
    action: 'INSERT',
    payload: {
      p_batch_id: batchId,
      p_business_id: input.business_id,
      p_branch_id: input.branch_id || null,
      p_batch_number: batchNumber,
      p_batch_date: batchDate,
      p_title: input.title.trim(),
      p_inputs: input.inputs.map((inp) => ({
        inventory_item_id: inp.inventory_item_id,
        quantity: Number(inp.quantity),
        unit_name: inp.unit_name,
        unit_cost: inp.unit_cost,
      })),
      p_outputs: input.outputs.map((out) => ({
        inventory_item_id: out.inventory_item_id,
        quantity: Number(out.quantity),
        unit_name: out.unit_name,
      })),
      p_milling_cost: milling,
      p_labor_cost: labor,
      p_fuel_cost: fuel,
      p_packaging_cost: packaging,
      p_other_cost: other,
      p_record_expense: Boolean(input.record_expense),
      p_expense_payment_method: input.expense_payment_method || 'cash',
      p_notes: input.notes || null,
    },
    created_at: now,
    status: 'pending',
    retry_count: 0,
  });

  return { batch, inputs: localInputs, outputs: localOutputs };
}

export interface OfflineInvoiceInput {
  user_id?: string;
  business_id: string;
  branch_id?: string | null;
  customer_id?: string | null;
  due_date?: string | null;
  notes?: string | null;
  items: Array<{
    product_id?: string | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
}

export async function recordOfflineInvoice(input: OfflineInvoiceInput): Promise<any> {
  const id = generateUUID();
  const now = new Date().toISOString();
  const today = now.split('T')[0];
  const invoiceNumber = `INV-${Date.now()}`;
  const subtotal = input.items.reduce((s, i) => s + i.total_price, 0);
  const tax_amount = subtotal * 0.15;
  const total_amount = subtotal + tax_amount;

  const invoiceRecord = {
    id,
    user_id: input.user_id || '',
    business_id: input.business_id,
    branch_id: input.branch_id || null,
    customer_id: input.customer_id || null,
    invoice_number: invoiceNumber,
    invoice_date: today,
    due_date: input.due_date || today,
    subtotal,
    tax_amount,
    total_amount,
    paid_amount: 0,
    status: 'draft',
    notes: input.notes || null,
    created_at: now,
    updated_at: now,
  };

  const itemsWithInvoiceId = input.items.map((item, idx) => ({
    id: `${id}-item-${idx}`,
    invoice_id: id,
    branch_id: input.branch_id || null,
    product_name: item.product_name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    total_price: item.total_price,
    product_id: item.product_id || null,
  }));

  await offlineDb.transaction('rw', [offlineDb.inventory, offlineDb.outbox], async () => {
    // reduce local inventory stock if applicable
    for (const item of input.items) {
      if (item.product_id) {
        const inv = await offlineDb.inventory.get(item.product_id);
        if (inv) {
          await offlineDb.inventory.update(item.product_id, {
            stock_quantity: Math.max(0, inv.stock_quantity - item.quantity),
            updated_at: now,
          });
        }
      }
    }

    await offlineDb.outbox.add({
      id,
      entity_type: 'invoice',
      action: 'INSERT',
      payload: invoiceRecord,
      items_payload: itemsWithInvoiceId,
      created_at: now,
      status: 'pending',
      retry_count: 0,
    });
  });

  return {
    ...invoiceRecord,
    invoice_items: itemsWithInvoiceId,
    is_offline: true,
    synced: false,
  };
}

// -------------------------------------------------------------
// Outbox Synchronization Engine (Local Outbox -> Supabase)
// -------------------------------------------------------------

function isTableMissingOrIgnorableError(err: any): boolean {
  if (!err) return true;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  const details = String(err.details || '').toLowerCase();
  if (
    code === '23505' ||
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '404' ||
    code === 'PGRST116' ||
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  ) {
    return true;
  }
  if (
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    details.includes('schema cache') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  ) {
    return true;
  }
  return false;
}

export interface SyncResult {
  success: number;
  failed: number;
  total: number;
  errors: string[];
}

export async function processOutboxSync(): Promise<SyncResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { success: 0, failed: 0, total: 0, errors: ['Device is offline'] };
  }

  // Ensure any un-synced attendance records in Dexie have outbox queue items
  try {
    const unsyncedAttendance = await offlineDb.attendance.where('synced').equals(0 as any).toArray();
    for (const att of unsyncedAttendance) {
      const existingOutbox = await offlineDb.outbox.where('id').equals(att.id).first();
      if (!existingOutbox) {
        await offlineDb.outbox.add({
          id: att.id,
          entity_type: 'attendance',
          action: att.clock_out_time ? 'UPDATE' : 'INSERT',
          payload: att,
          created_at: att.updated_at || att.created_at || new Date().toISOString(),
          status: 'pending',
          retry_count: 0,
        });
      }
    }
  } catch (e) {
    console.warn('Error checking unsynced attendance:', e);
  }

  // Find all pending or failed outbox records, ordered by dependency then queue_id
  const rawPendingActions = await offlineDb.outbox
    .where('status')
    .anyOf(['pending', 'failed'])
    .sortBy('queue_id');

  const priorityMap: Record<OutboxAction['entity_type'], number> = {
    supplier: 1,
    customer: 1,
    inventory: 2,
    unit_conversion: 3,
    farmer_advance: 4,
    produce_purchase: 5,
    production_batch: 6,
    produce_settlement: 6,
    supplier_payment: 7,
    sale: 8,
    invoice: 8,
    expense: 8,
    inventory_stock: 9,
    attendance: 10,
  };

  const pendingActions = [...rawPendingActions].sort((a, b) => {
    const pDiff = (priorityMap[a.entity_type] ?? 9) - (priorityMap[b.entity_type] ?? 9);
    if (pDiff !== 0) return pDiff;
    return (a.queue_id ?? 0) - (b.queue_id ?? 0);
  });

  if (!pendingActions || pendingActions.length === 0) {
    return { success: 0, failed: 0, total: 0, errors: [] };
  }

  let successCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const action of pendingActions) {
    if (!action.queue_id) continue;

    try {
      // Mark as syncing
      await offlineDb.outbox.update(action.queue_id, { status: 'syncing' });

      if (action.entity_type === 'customer' && action.action === 'INSERT') {
        const { error } = await supabase.from('customers').insert({
          id: action.payload.id,
          user_id: action.payload.user_id,
          business_id: action.payload.business_id,
          branch_id: action.payload.branch_id || null,
          name: action.payload.name,
          email: action.payload.email || null,
          phone: action.payload.phone || null,
        });

        if (error && error.code !== '23505') { // 23505 = unique constraint (already inserted)
          throw error;
        }

        // Successfully synced
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'sale' && action.action === 'INSERT') {
        const sale = action.payload as LocalSale;
        const items = (action.items_payload || []) as LocalSaleItem[];

        // 1. Insert sale into Supabase
        const { error: saleError } = await supabase.from('sales').insert({
          id: sale.id,
          user_id: sale.user_id || (await supabase.auth.getUser()).data.user?.id || '',
          business_id: sale.business_id,
          branch_id: sale.branch_id || null,
          customer_id: sale.customer_id || null,
          invoice_id: sale.invoice_id || null,
          sale_date: sale.sale_date,
          total_amount: sale.total_amount,
          payment_method: sale.payment_method,
          notes: sale.notes || null,
          created_at: sale.created_at,
        });

        if (saleError && saleError.code !== '23505') {
          throw saleError;
        }

        // 2. Insert sale items if any
        if (items && items.length > 0) {
          const formattedItems = items.map(item => ({
            id: item.id,
            sale_id: sale.id,
            product_id: item.product_id || null,
            product_name: item.product_name,
            quantity: item.quantity,
            unit_price: item.unit_price,
            total_price: item.total_price,
            user_id: item.user_id || sale.user_id || (supabase.auth.getUser() as any)?.data?.user?.id || '',
            business_id: item.business_id || sale.business_id,
            branch_id: item.branch_id || sale.branch_id || null,
          }));

          const { error: itemsError } = await supabase.from('sale_items').insert(formattedItems);
          if (itemsError && itemsError.code !== '23505') {
            console.error('Error syncing offline sale items:', itemsError);
          }

          // 3. Deduct remote inventory stock
          for (const item of items) {
            if (item.product_id) {
              const { data: invRow } = await supabase
                .from('inventory')
                .select('stock_quantity')
                .eq('id', item.product_id)
                .single();

              if (invRow) {
                await supabase
                  .from('inventory')
                  .update({
                    stock_quantity: Math.max(0, (invRow.stock_quantity || 0) - item.quantity),
                  })
                  .eq('id', item.product_id);
              }
            }
          }
        }

        // Mark local sale as synced
        await offlineDb.sales.update(sale.id, { synced: true, is_offline: false });
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'expense' && action.action === 'INSERT') {
        const expense = action.payload as LocalExpense;

        const { error: expenseError } = await supabase.from('expenses').insert({
          id: expense.id,
          user_id: expense.user_id || (await supabase.auth.getUser()).data.user?.id || '',
          business_id: expense.business_id,
          branch_id: expense.branch_id || null,
          supplier_id: expense.supplier_id || null,
          description: expense.description,
          amount: expense.amount,
          payment_method: expense.payment_method,
          category: expense.category || null,
          expense_date: expense.expense_date,
          notes: expense.notes || null,
          created_at: expense.created_at,
        });

        if (expenseError && expenseError.code !== '23505') {
          throw expenseError;
        }

        // Mark local expense as synced
        await offlineDb.expenses.update(expense.id, { synced: true, is_offline: false });
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'attendance') {
        const record = action.payload;
        try {
          if (action.action === 'INSERT') {
            const { error: attError } = await supabase.from('staff_attendance' as any).upsert({
              id: record.id,
              business_id: record.business_id,
              branch_id: record.branch_id || null,
              user_id: record.user_id,
              staff_name: record.staff_name,
              staff_email: record.staff_email || null,
              staff_role: record.staff_role || 'staff',
              clock_in_time: record.clock_in_time,
              clock_out_time: record.clock_out_time || null,
              status: record.status || 'on_duty',
              clock_in_device_info: record.clock_in_device_info || null,
              clock_out_notes: record.clock_out_notes || null,
              total_minutes: record.total_minutes || null,
              created_at: record.created_at,
              updated_at: record.updated_at || record.created_at,
            });

            if (attError && !isTableMissingOrIgnorableError(attError)) {
              throw attError;
            }
          } else if (action.action === 'UPDATE') {
            const { error: attError } = await supabase.from('staff_attendance' as any).update({
              clock_out_time: record.clock_out_time,
              status: record.status,
              clock_out_notes: record.clock_out_notes || null,
              total_minutes: record.total_minutes || null,
              updated_at: record.updated_at,
            }).eq('id', record.id);

            if (attError && !isTableMissingOrIgnorableError(attError)) {
              throw attError;
            }
          }
        } catch (attErr: any) {
          if (!isTableMissingOrIgnorableError(attErr)) {
            throw attErr;
          }
        }

        // Dual-write to activity_logs for cross-environment visibility (localhost <-> staging)
        try {
          if (record.user_id && record.business_id) {
            await supabase.from('activity_logs').insert({
              user_id: record.user_id,
              business_id: record.business_id,
              action: action.action === 'INSERT' ? 'attendance_clock_in' : 'attendance_clock_out',
              entity_type: 'attendance',
              entity_id: record.id,
              metadata: {
                ...record,
                attendance: record,
              },
            });
          }
        } catch (logErr) {
          console.warn('Could not dual-log attendance to activity_logs:', logErr);
        }

        await offlineDb.attendance.update(action.id, { synced: true, is_offline: false });
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'inventory' && action.action === 'INSERT') {
        const payload = action.payload as Record<string, unknown>;
        const userId = (payload.user_id as string) || (await supabase.auth.getUser()).data.user?.id || '';
        const { error: invError } = await supabase.from('inventory').insert({
          ...(payload as Record<string, unknown>),
          user_id: userId,
        } as never);
        if (invError && invError.code !== '23505' && !isTableMissingOrIgnorableError(invError)) {
          throw invError;
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'inventory_stock' && action.action === 'UPDATE') {
        const { id, newQuantity } = (action.payload || {}) as { id?: string; newQuantity?: number };
        if (id && typeof newQuantity === 'number') {
          const { error: stockError } = await supabase
            .from('inventory')
            .update({ stock_quantity: newQuantity, updated_at: new Date().toISOString() })
            .eq('id', id);
          if (stockError && !isTableMissingOrIgnorableError(stockError)) {
            throw stockError;
          }
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'supplier' && action.action === 'INSERT') {
        const payload = action.payload as Record<string, unknown>;
        const userId = (payload.user_id as string) || (await supabase.auth.getUser()).data.user?.id || '';
        const { error: supError } = await supabase.from('suppliers').insert({
          ...payload,
          user_id: userId,
        } as never);
        if (supError && supError.code !== '23505' && !isTableMissingOrIgnorableError(supError)) {
          throw supError;
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'unit_conversion' && action.action === 'INSERT') {
        const { error: convError } = await supabase.from('unit_conversions').insert(action.payload as never);
        if (convError && convError.code !== '23505' && !isTableMissingOrIgnorableError(convError)) {
          throw convError;
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'produce_purchase' && action.action === 'INSERT') {
        const p = action.payload as unknown as LocalProducePurchase & { record_expense?: boolean };
        const { error: ppError } = await supabase.rpc('record_produce_purchase', {
          p_business_id: p.business_id,
          p_supplier_id: p.supplier_id,
          p_inventory_item_id: p.inventory_item_id,
          p_quantity: p.quantity,
          p_unit_name: p.unit_name,
          p_conversion_factor: p.conversion_factor,
          p_unit_price: p.unit_price,
          p_branch_id: p.branch_id || null,
          p_purchase_date: p.purchase_date,
          p_grade: p.grade || null,
          p_deduction_pct: p.deduction_pct || 0,
          p_advance_deducted: p.advance_deducted || 0,
          p_amount_paid: p.amount_paid || 0,
          p_payment_method: p.payment_method || 'credit',
          p_notes: p.notes || null,
          p_purchase_number: p.purchase_number,
          p_purchase_id: p.id,
          p_record_expense: Boolean(p.record_expense),
        });
        if (ppError && ppError.code !== '23505' && !isTableMissingOrIgnorableError(ppError)) {
          throw ppError;
        }
        await offlineDb.produce_purchases.update(p.id, { synced: true, is_offline: false });
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'farmer_advance' && action.action === 'INSERT') {
        const adv = action.payload as unknown as LocalFarmerAdvance;
        const { error: advError } = await supabase.rpc('record_farmer_advance', {
          p_business_id: adv.business_id,
          p_supplier_id: adv.supplier_id,
          p_amount: adv.amount,
          p_branch_id: adv.branch_id || null,
          p_advance_date: adv.advance_date,
          p_disbursement_method: adv.disbursement_method || 'cash',
          p_reference_number: adv.reference_number || null,
          p_purpose: adv.purpose || null,
          p_notes: adv.notes || null,
          p_advance_number: adv.advance_number,
          p_advance_id: adv.id,
        });
        if (advError && advError.code !== '23505' && !isTableMissingOrIgnorableError(advError)) {
          throw advError;
        }
        await offlineDb.farmer_advances.update(adv.id, { synced: true, is_offline: false });
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'produce_settlement' && action.action === 'INSERT') {
        const s = action.payload as {
          payment_id: string;
          business_id: string;
          branch_id?: string | null;
          supplier_id: string;
          payment_date?: string;
          payment_amount: number;
          advance_amount?: number;
          payment_method?: string;
          reference_number?: string | null;
          notes?: string | null;
          allocations?: SettlementAllocationInput[] | null;
        };
        const { error: settleError } = await supabase.rpc('settle_produce_purchases', {
          p_business_id: s.business_id,
          p_supplier_id: s.supplier_id,
          p_branch_id: s.branch_id || null,
          p_payment_date: s.payment_date || new Date().toISOString().split('T')[0],
          p_payment_amount: s.payment_amount || 0,
          p_advance_amount: s.advance_amount || 0,
          p_payment_method: s.payment_method || 'cash',
          p_reference_number: s.reference_number || null,
          p_notes: s.notes || null,
          p_allocations: s.allocations ? (s.allocations as unknown as never) : null,
          p_payment_id: s.payment_id,
        });
        if (settleError && settleError.code !== '23505' && !isTableMissingOrIgnorableError(settleError)) {
          throw settleError;
        }
        if (s.payment_id) {
          await offlineDb.supplier_payments.update(s.payment_id, { synced: true, is_offline: false }).catch(() => {});
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'production_batch' && action.action === 'INSERT') {
        const p = action.payload as {
          p_batch_id: string;
          p_business_id: string;
          p_branch_id?: string | null;
          p_batch_number?: string | null;
          p_batch_date?: string;
          p_title: string;
          p_inputs: Array<{ inventory_item_id: string; quantity: number; unit_name: string; unit_cost?: number }>;
          p_outputs: Array<{ inventory_item_id: string; quantity: number; unit_name: string }>;
          p_milling_cost?: number;
          p_labor_cost?: number;
          p_fuel_cost?: number;
          p_packaging_cost?: number;
          p_other_cost?: number;
          p_record_expense?: boolean;
          p_expense_payment_method?: string;
          p_notes?: string | null;
        };
        const { error: batchErr } = await supabase.rpc('record_production_batch', {
          p_batch_id: p.p_batch_id,
          p_business_id: p.p_business_id,
          p_branch_id: p.p_branch_id || null,
          p_batch_number: p.p_batch_number || null,
          p_batch_date: p.p_batch_date,
          p_title: p.p_title,
          p_inputs: p.p_inputs as unknown as never,
          p_outputs: p.p_outputs as unknown as never,
          p_milling_cost: p.p_milling_cost || 0,
          p_labor_cost: p.p_labor_cost || 0,
          p_fuel_cost: p.p_fuel_cost || 0,
          p_packaging_cost: p.p_packaging_cost || 0,
          p_other_cost: p.p_other_cost || 0,
          p_record_expense: Boolean(p.p_record_expense),
          p_expense_payment_method: p.p_expense_payment_method || 'cash',
          p_notes: p.p_notes || null,
        });
        if (batchErr && batchErr.code !== '23505' && !isTableMissingOrIgnorableError(batchErr)) {
          throw batchErr;
        }
        await offlineDb.production_batches.update(p.p_batch_id, { synced: true, is_offline: false }).catch(() => {});
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'supplier_payment' && action.action === 'INSERT') {
        const payload = action.payload as Record<string, unknown>;
        const userId = (payload.user_id as string) || (await supabase.auth.getUser()).data.user?.id || '';
        const { error: payError } = await supabase.from('supplier_payments').insert({
          ...payload,
          user_id: userId,
        } as never);
        if (payError && payError.code !== '23505' && !isTableMissingOrIgnorableError(payError)) {
          throw payError;
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else if (action.entity_type === 'invoice' && action.action === 'INSERT') {
        const { error: invError } = await supabase.from('invoices').insert(action.payload as never);
        if (invError && invError.code !== '23505' && !isTableMissingOrIgnorableError(invError)) {
          throw invError;
        }
        if (action.items_payload && action.items_payload.length > 0) {
          const { error: itemsError } = await supabase.from('invoice_items').insert(action.items_payload as never);
          if (itemsError && !isTableMissingOrIgnorableError(itemsError)) {
            console.warn('Error syncing invoice items:', itemsError);
          }
        }
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
      } else {
        // Unknown or unhandled, remove to prevent queue blockage
        await offlineDb.outbox.delete(action.queue_id);
      }
    } catch (err: any) {
      if (isTableMissingOrIgnorableError(err)) {
        // If table doesn't exist remotely (e.g. PGRST205), delete outbox item so queue doesn't block
        await offlineDb.outbox.delete(action.queue_id);
        successCount++;
        continue;
      }

      console.error(`Sync error on queue item ${action.queue_id}:`, err);
      const errMsg = err?.message || 'Sync failed';
      errors.push(errMsg);
      failedCount++;

      await offlineDb.outbox.update(action.queue_id, {
        status: 'failed',
        retry_count: (action.retry_count || 0) + 1,
        last_error: errMsg,
      });
    }
  }

  await offlineDb.meta.put({
    key: 'last_sync_completed_at',
    value: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  return {
    success: successCount,
    failed: failedCount,
    total: pendingActions.length,
    errors,
  };
}

export async function getPendingOutboxCount(): Promise<number> {
  try {
    return await offlineDb.outbox.where('status').anyOf(['pending', 'failed', 'syncing']).count();
  } catch {
    return 0;
  }
}
