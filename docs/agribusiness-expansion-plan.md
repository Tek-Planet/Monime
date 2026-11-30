# MiBuks Agribusiness Expansion Plan (Phase 1 & Roadmap)

**Status:** Planned (Not yet implemented — paused until Dev/Prod environment separation is in place)  
**Target:** Layer agribusiness workflows onto existing MiBuks tables, hooks, reporting, and Dexie offline sync without breaking existing `food`, `retail`, `service`, or `professional_services` users.

---

## 1. Non-Breaking Architecture Principles

1. **Additive, Nullable Schema Extensions**: All new columns on `businesses`, `suppliers`, `inventory`, and `supplier_payments` use nullable fields or safe defaults (`supplier_type = 'general'`, `base_unit = 'unit'`, `item_type = 'retail_product'`) so existing businesses continue operating unchanged.
2. **Preserve Existing Accounting Triggers (No Expense Double-Counting)**:
   - Existing PostgreSQL triggers (`adjust_supplier_balance` on `expenses` and `adjust_supplier_balance_from_payments` on `supplier_payments`) already separate recording credit purchases from recording payments.
   - **Rule**: Recording a produce purchase records inventory + farmer payable balance (and optionally purchase cost/COGS once, per accounting preference). **Settling or paying for a recorded purchase ONLY updates `supplier_payments`, `purchase_payment_allocations`, `produce_purchases`, and `suppliers.current_balance` — it must NEVER create a second `expenses` row.**
3. **Activity-Gated UI**: Agribusiness modules, dashboard cards, and tabs appear only when `business_type === 'agribusiness'` (or agribusiness activities are enabled on `businesses`).
4. **Offline-First Parity**: Produce purchases, unit conversions, cash/external farmer payments, advances, and processing batches continue working offline via Dexie (`MibuksOfflineDB`) + Outbox sync. Live **Business Wallet** funding and payouts require an online connection.

---

## 2. Phase 1 Detailed Scope (Foundation, Onboarding, Farmer Profiles & Produce Purchases)

### 2.1 Database Schema Additions & Extensions (Phase 1 Migration)

#### A. `businesses` (Alter Table)
- `agri_activities text[] DEFAULT '{}'` — Multi-select values:
  - `'farming'`
  - `'input_supply'`
  - `'produce_buying'`
  - `'processing'`
  - `'distribution'`
  - `'retail'`
  - `'agricultural_services'`
- `enabled_modules jsonb DEFAULT '{}'::jsonb` — Derived feature flags from selected activities (overrideable in Settings).

#### B. `suppliers` (Alter Table — Reused for Farmers)
- `supplier_type text NOT NULL DEFAULT 'general'` (`'general' | 'farmer'`)
- `farm_location text`
- `gps_coordinates jsonb` (`{ lat, lng }`)
- `crops_or_products text[] DEFAULT '{}'`
- `payout_method text` (`'cash' | 'mobile_money' | 'bank'`)
- `mobile_money_number text`
- `mobile_money_network text`
- `bank_name text`
- `account_number text`
- `account_name text`
- `advance_balance numeric NOT NULL DEFAULT 0` (kept separate from `current_balance` owed to farmer for delivered produce)

#### C. `inventory` (Alter Table)
- `item_type text NOT NULL DEFAULT 'retail_product'` (`'raw_produce' | 'finished_good' | 'farm_input' | 'retail_product'`)
- `base_unit text NOT NULL DEFAULT 'unit'` (e.g., `'kg'`, `'litre'`, `'piece'`, `'unit'`)
- `default_grade text`

#### D. `unit_conversions` (New Table)
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE`
- `inventory_item_id uuid NULL REFERENCES inventory(id) ON DELETE CASCADE` (null = business-wide default; non-null = crop/item-specific override, e.g., `1 Cocoa Bag = 62.5 kg`)
- `unit_name text NOT NULL` (e.g., `'Bag'`, `'50kg Bag'`, `'Tonne'`, `'Crate'`, `'Bushel'`)
- `base_unit text NOT NULL` (e.g., `'kg'`, `'litre'`)
- `conversion_to_base numeric NOT NULL CHECK (conversion_to_base > 0)`
- `is_active boolean DEFAULT true`
- `created_at`, `updated_at`

#### E. `produce_purchases` (New Table)
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE`
- `branch_id uuid NULL REFERENCES branches(id)`
- `supplier_id uuid NOT NULL REFERENCES suppliers(id)` (farmer)
- `inventory_item_id uuid NOT NULL REFERENCES inventory(id)`
- `purchase_number text NOT NULL`
- `purchase_date date NOT NULL DEFAULT CURRENT_DATE`
- `quantity numeric NOT NULL CHECK (quantity > 0)`
- `unit_name text NOT NULL`
- `conversion_factor numeric NOT NULL DEFAULT 1`
- `base_quantity numeric NOT NULL CHECK (base_quantity > 0)`
- `unit_price numeric NOT NULL CHECK (unit_price >= 0)` (price per entered unit)
- `grade text`
- `deduction_pct numeric DEFAULT 0` (optional moisture/impurity deduction)
- `gross_amount numeric NOT NULL`
- `advance_deducted numeric NOT NULL DEFAULT 0`
- `net_payable numeric NOT NULL`
- `amount_paid numeric NOT NULL DEFAULT 0`
- `balance_due numeric NOT NULL`
- `payment_status text NOT NULL DEFAULT 'unpaid'` (`'unpaid' | 'partial' | 'paid'`)
- `expense_id uuid NULL REFERENCES expenses(id)` (optional, depending on accounting preference)
- `notes text`
- `created_by uuid`
- `created_at`, `updated_at`

#### F. RLS & Triggers (Phase 1)
- Add business-member-aware RLS policies (`is_business_member` / owner + branch access) on `unit_conversions`, `produce_purchases`, and update `supplier_payments` so authorized staff (not just original `user_id`) can operate within permissions.
- Trigger / RPC `record_produce_purchase`:
  - Validates positive quantities & conversion factor.
  - Increments `inventory.stock_quantity` by `base_quantity` and updates weighted-average `cost_price`.
  - Updates `suppliers.current_balance += balance_due`.
  - If `advance_deducted > 0`, decrements `suppliers.advance_balance` (and records deduction in Phase 2 `farmer_advances` / `purchase_payment_allocations`).

---

### 2.2 Agribusiness Onboarding & Personalization
- **Files**: `src/lib/businessArchetypes.ts`, `src/pages/Onboarding.tsx`, `src/components/onboarding/BusinessDetailsForm.tsx`, `src/components/Dashboard.tsx`, `src/components/Layout.tsx`.
- **Changes**:
  - Add `'agri'` to `BusinessArchetype` and `'Agribusiness'` to `BUSINESS_TYPES`.
  - Render multi-select activity chips (`Farming`, `Input Supply`, `Produce Buying / Aggregation`, `Processing`, `Distribution`, `Retail`, `Agricultural Services`) when Agribusiness is chosen (and allow updating activities in `Settings`).
  - Add `getAgriDashboardConfig(agriActivities)` to personalize:
    - Navigation items & Quick Access tiles.
    - Dashboard KPI cards (Produce Bought, Amount Owed to Farmers, Active Advances, Raw vs. Finished Stock).
    - Starter categories and default units (`kg`, `50kg Bag`, `100kg Bag`, `Tonne`, `Litre`).

---

### 2.3 Farmer Profiles (Adapted from `Suppliers`)
- **Files**: `src/hooks/useSuppliers.ts`, `src/pages/Suppliers.tsx`, `src/components/AddSupplierModal.tsx`, `src/components/EditSupplierModal.tsx`, `src/components/ViewSupplierModal.tsx`.
- **Changes**:
  - Filter tabs on `Suppliers.tsx`: **All | Farmers | General Suppliers**.
  - Farmer-specific fields in Add/Edit modals when `supplier_type === 'farmer'`:
    - Farm / Community Location (+ optional GPS)
    - Products / Crops Supplied (multi-tag)
    - Payout details (Cash, Mobile Money network + number, Bank + account details)
  - Enhanced `ViewSupplierModal`:
    - Summary cards: Total Supplied, Total Paid, Outstanding Balance Owed, Active Advance Balance.
    - Tabs: `Details` | `Deliveries / Purchases` | `Payments & Advances` | `Expenses`.
  - No MiBuks login or user account required for farmers.

---

### 2.4 Produce Purchases & Configurable Unit Conversions
- **Files**:
  - New: `src/hooks/useUnitConversions.ts`, `src/hooks/useProducePurchases.ts`, `src/pages/ProducePurchases.tsx`, `src/components/RecordProducePurchaseModal.tsx`, `src/components/UnitConversionsModal.tsx`.
  - Updated: `src/hooks/useInventory.ts`, `src/components/AddInventoryModal.tsx` (`item_type` & `base_unit`).
- **Workflow**:
  1. Select Farmer (with inline quick-add farmer).
  2. Select Produce Item (filters `raw_produce` or quick-add raw produce with `base_unit`).
  3. Enter Quantity, Unit (`Bags`, `kg`, etc.), Unit Price, optional Grade & deduction %.
  4. Auto-calculate `base_quantity` using item-specific or business-wide `unit_conversions` and compute `gross_amount`.
  5. Choose immediate payment status (`Credit / Pay Later`, `Cash`, `External MoMo/Bank`, or `Partial Payment`).
  6. Update `inventory` stock in `base_unit` + update farmer payable balance without duplicating expenses.

---

### 2.5 Offline Sync Extensions (Phase 1)
- **Files**: `src/lib/offlineDb.ts`, `src/lib/offlineSyncEngine.ts`.
- **Changes**:
  - Bump Dexie version to add local tables: `unit_conversions`, `produce_purchases`, `supplier_payments`.
  - Add corresponding `OutboxAction['entity_type']` handlers with ordered dependency replay (`suppliers` → `inventory` → `produce_purchases` → `supplier_payments`).

---

## 3. Later Phases Summary

### Phase 2 — Partial Payments, Batch Settlements & Farmer Advances
- New tables: `farmer_advances`, `purchase_payment_allocations`.
- Extend `RecordSupplierPaymentModal.tsx` + add `BatchSettleFarmerModal.tsx` & `RecordFarmerAdvanceModal.tsx`:
  - Pay part of a single purchase (`balance_due` updated, `payment_status = 'partial'`).
  - Pay multiple deliveries together in one settlement (FIFO or manual allocation).
  - Issue farmer advances (Cash / External / Wallet) and deduct them during produce purchase delivery or settlement.
  - Keep Cash & External Bank/MoMo channels available offline and online; zero duplicate expense rows.

### Phase 3 — Business Wallet & Payment Partner Integration
- New tables: `business_wallets`, `wallet_transactions`.
- RBAC via `usePageAccess.ts` (`'wallet'` capability, default Owner-only + optional PIN confirmation).
- Server-side Edge Functions (`wallet-fund`, `wallet-payout`, `wallet-webhook`):
  - Pay-in funding via confirmed payment partner channel.
  - Outbound payouts to farmer/supplier Mobile Money or Bank accounts using row-level balance locking (`pending` → `confirmed`/`failed`), auto-linking `wallet_transaction_id` to `supplier_payments` and `purchase_payment_allocations` only upon webhook confirmation.
  - Online-only guard on wallet funding/payouts.

### Phase 4 — Production/Processing & Agribusiness Reporting
- New tables: `production_batches`, `production_inputs`, `production_outputs`.
- Optional `Processing` page to consume raw materials from `inventory`, record milling/labor/fuel processing costs, and add finished products with calculated unit cost.
- Extend `src/pages/Reports.tsx`, `src/hooks/useAnalytics.ts`, and `src/utils/pdfTemplate.ts` with:
  - Purchases by Farmer & Quantities Supplied (`base_unit` + bought units)
  - Farmer Balances & Advances Aging
  - Raw vs. Farm Inputs vs. Finished Stock Valuation
  - Processing Yields, Production Costs & Sales Margins

---

## 4. Open Decisions to Confirm Before Starting Phase 1

1. **Wallet Payout Provider (Phase 3)**: Confirm whether payouts should target **Monime**, **Flutterwave**, or **both** (based on business country/currency).
2. **Purchase-to-Expense Accounting Preference**: Confirm whether a recorded produce purchase should also post a single **Purchases / COGS** entry into `Expenses` at purchase time (while payments settle payables only), or remain strictly in **Inventory / Payables** until sold/processed.
