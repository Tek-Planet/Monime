import { supabase } from '@/integrations/supabase/client';
import { 
  offlineDb, 
  type LocalInventoryItem, 
  type LocalCustomer, 
  type LocalSupplier, 
  type LocalUnitConversion,
  type LocalProducePurchase,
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
    produce_purchase: 4,
    supplier_payment: 5,
    sale: 6,
    invoice: 6,
    expense: 6,
    inventory_stock: 7,
    attendance: 8,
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
