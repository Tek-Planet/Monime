-- ============================================================================
-- MiBuks Agribusiness Expansion — Phase 1 Migration
-- Additive, non-breaking schema extensions for:
--   1. businesses (agri_activities, enabled_modules)
--   2. suppliers (farmer profile fields, payout details, advance_balance)
--   3. inventory (item_type, base_unit, default_grade)
--   4. unit_conversions (business-wide & crop-specific unit conversions)
--   5. produce_purchases (harvest / aggregation intake + stock & balance RPC)
--   6. supplier_payments (linkable produce_purchase_id, member-aware RLS)
-- ============================================================================

-- 0) Ensure required helper functions exist (no-op if already present)
DO $$
BEGIN
  IF to_regprocedure('public.update_updated_at_column()') IS NULL THEN
    EXECUTE $exec$
      CREATE FUNCTION public.update_updated_at_column()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = ''
      AS $fn$
      BEGIN
        NEW.updated_at = now();
        RETURN NEW;
      END;
      $fn$;
    $exec$;
  END IF;

  IF to_regprocedure('public.is_business_member(uuid, uuid)') IS NULL
     AND to_regclass('public.organization_members') IS NOT NULL THEN
    EXECUTE $exec$
      CREATE FUNCTION public.is_business_member(_user_id uuid, _business_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $fn$
        SELECT EXISTS (
          SELECT 1
          FROM public.organization_members
          WHERE user_id = _user_id
            AND business_id = _business_id
            AND is_active = true
        );
      $fn$;
    $exec$;
  END IF;

  IF to_regprocedure('public.is_system_admin(uuid)') IS NULL
     AND to_regclass('public.user_roles') IS NOT NULL THEN
    EXECUTE $exec$
      CREATE FUNCTION public.is_system_admin(_user_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $fn$
        SELECT EXISTS (
          SELECT 1
          FROM public.user_roles
          WHERE user_id = _user_id
            AND role::text IN ('admin', 'system_admin')
        );
      $fn$;
    $exec$;
  END IF;
END $$;

-- 1) Extend businesses
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS agri_activities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS enabled_modules jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2) Extend suppliers for Farmer Profiles
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS supplier_type text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS farm_location text,
  ADD COLUMN IF NOT EXISTS gps_coordinates jsonb,
  ADD COLUMN IF NOT EXISTS crops_or_products text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS payout_method text,
  ADD COLUMN IF NOT EXISTS mobile_money_number text,
  ADD COLUMN IF NOT EXISTS mobile_money_network text,
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS account_number text,
  ADD COLUMN IF NOT EXISTS account_name text,
  ADD COLUMN IF NOT EXISTS advance_balance numeric NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_supplier_type_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_supplier_type_check
      CHECK (supplier_type IN ('general', 'farmer'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_payout_method_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_payout_method_check
      CHECK (payout_method IS NULL OR payout_method IN ('cash', 'mobile_money', 'bank'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_suppliers_business_type
  ON public.suppliers(business_id, supplier_type);

-- 3) Extend inventory for Agribusiness item types & base units
ALTER TABLE public.inventory
  ADD COLUMN IF NOT EXISTS item_type text NOT NULL DEFAULT 'retail_product',
  ADD COLUMN IF NOT EXISTS base_unit text NOT NULL DEFAULT 'unit',
  ADD COLUMN IF NOT EXISTS default_grade text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inventory_item_type_check'
  ) THEN
    ALTER TABLE public.inventory
      ADD CONSTRAINT inventory_item_type_check
      CHECK (item_type IN ('raw_produce', 'finished_good', 'farm_input', 'retail_product'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inventory_business_item_type
  ON public.inventory(business_id, item_type);

-- 4) Create unit_conversions table
CREATE TABLE IF NOT EXISTS public.unit_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  inventory_item_id uuid NULL REFERENCES public.inventory(id) ON DELETE CASCADE,
  unit_name text NOT NULL,
  base_unit text NOT NULL DEFAULT 'kg',
  conversion_to_base numeric NOT NULL CHECK (conversion_to_base > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unit_conversions_business
  ON public.unit_conversions(business_id, is_active);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unit_conversions_unique_rule
  ON public.unit_conversions (
    business_id,
    COALESCE(inventory_item_id, '00000000-0000-0000-0000-000000000000'::uuid),
    LOWER(TRIM(unit_name))
  );

DROP TRIGGER IF EXISTS update_unit_conversions_updated_at ON public.unit_conversions;
CREATE TRIGGER update_unit_conversions_updated_at
  BEFORE UPDATE ON public.unit_conversions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5) Create produce_purchases table
CREATE TABLE IF NOT EXISTS public.produce_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory(id) ON DELETE RESTRICT,
  purchase_number text NOT NULL,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  quantity numeric NOT NULL CHECK (quantity > 0),
  unit_name text NOT NULL,
  conversion_factor numeric NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
  base_quantity numeric NOT NULL CHECK (base_quantity > 0),
  unit_price numeric NOT NULL CHECK (unit_price >= 0),
  grade text,
  deduction_pct numeric NOT NULL DEFAULT 0 CHECK (deduction_pct >= 0 AND deduction_pct <= 100),
  gross_amount numeric NOT NULL CHECK (gross_amount >= 0),
  advance_deducted numeric NOT NULL DEFAULT 0 CHECK (advance_deducted >= 0),
  net_payable numeric NOT NULL CHECK (net_payable >= 0),
  amount_paid numeric NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_due numeric NOT NULL CHECK (balance_due >= 0),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  payment_method text,
  expense_id uuid NULL REFERENCES public.expenses(id) ON DELETE SET NULL,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_produce_purchases_business_date
  ON public.produce_purchases(business_id, purchase_date DESC);

CREATE INDEX IF NOT EXISTS idx_produce_purchases_supplier
  ON public.produce_purchases(supplier_id, purchase_date DESC);

CREATE INDEX IF NOT EXISTS idx_produce_purchases_branch
  ON public.produce_purchases(branch_id);

DROP TRIGGER IF EXISTS update_produce_purchases_updated_at ON public.produce_purchases;
CREATE TRIGGER update_produce_purchases_updated_at
  BEFORE UPDATE ON public.produce_purchases
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6) Extend supplier_payments with optional branch & produce purchase link
ALTER TABLE public.supplier_payments
  ADD COLUMN IF NOT EXISTS branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS produce_purchase_id uuid NULL REFERENCES public.produce_purchases(id) ON DELETE SET NULL;

-- 7) Row Level Security & Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_conversions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produce_purchases TO authenticated;

ALTER TABLE public.unit_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_purchases ENABLE ROW LEVEL SECURITY;

-- unit_conversions policies
DROP POLICY IF EXISTS "Business members can view unit conversions" ON public.unit_conversions;
CREATE POLICY "Business members can view unit conversions"
  ON public.unit_conversions FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = unit_conversions.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can insert unit conversions" ON public.unit_conversions;
CREATE POLICY "Business members can insert unit conversions"
  ON public.unit_conversions FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = unit_conversions.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can update unit conversions" ON public.unit_conversions;
CREATE POLICY "Business members can update unit conversions"
  ON public.unit_conversions FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = unit_conversions.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can delete unit conversions" ON public.unit_conversions;
CREATE POLICY "Business members can delete unit conversions"
  ON public.unit_conversions FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = unit_conversions.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

-- produce_purchases policies
DROP POLICY IF EXISTS "Business members can view produce purchases" ON public.produce_purchases;
CREATE POLICY "Business members can view produce purchases"
  ON public.produce_purchases FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = produce_purchases.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can insert produce purchases" ON public.produce_purchases;
CREATE POLICY "Business members can insert produce purchases"
  ON public.produce_purchases FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = produce_purchases.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can update produce purchases" ON public.produce_purchases;
CREATE POLICY "Business members can update produce purchases"
  ON public.produce_purchases FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = produce_purchases.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can delete produce purchases" ON public.produce_purchases;
CREATE POLICY "Business members can delete produce purchases"
  ON public.produce_purchases FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = produce_purchases.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

-- Upgrade supplier_payments RLS so authorized staff/members can also operate within their business
DROP POLICY IF EXISTS "Users can view their own supplier payments" ON public.supplier_payments;
DROP POLICY IF EXISTS "Business members can view supplier payments" ON public.supplier_payments;
CREATE POLICY "Business members can view supplier payments"
  ON public.supplier_payments FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = supplier_payments.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can create their own supplier payments" ON public.supplier_payments;
DROP POLICY IF EXISTS "Business members can insert supplier payments" ON public.supplier_payments;
CREATE POLICY "Business members can insert supplier payments"
  ON public.supplier_payments FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = supplier_payments.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can update their own supplier payments" ON public.supplier_payments;
DROP POLICY IF EXISTS "Business members can update supplier payments" ON public.supplier_payments;
CREATE POLICY "Business members can update supplier payments"
  ON public.supplier_payments FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = supplier_payments.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete their own supplier payments" ON public.supplier_payments;
DROP POLICY IF EXISTS "Business members can delete supplier payments" ON public.supplier_payments;
CREATE POLICY "Business members can delete supplier payments"
  ON public.supplier_payments FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = supplier_payments.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

-- 8) Atomic RPC: record_produce_purchase
-- Safely inserts produce_purchases, increments inventory stock_quantity (weighted-average cost),
-- credits supplier current_balance, deducts advance_balance if applicable, and inserts
-- supplier_payments row if amount_paid > 0 (without creating duplicate expenses).
CREATE OR REPLACE FUNCTION public.record_produce_purchase(
  p_business_id uuid,
  p_supplier_id uuid,
  p_inventory_item_id uuid,
  p_quantity numeric,
  p_unit_name text,
  p_conversion_factor numeric DEFAULT 1,
  p_unit_price numeric DEFAULT 0,
  p_branch_id uuid DEFAULT NULL,
  p_purchase_date date DEFAULT CURRENT_DATE,
  p_grade text DEFAULT NULL,
  p_deduction_pct numeric DEFAULT 0,
  p_advance_deducted numeric DEFAULT 0,
  p_amount_paid numeric DEFAULT 0,
  p_payment_method text DEFAULT 'credit',
  p_notes text DEFAULT NULL,
  p_purchase_number text DEFAULT NULL,
  p_purchase_id uuid DEFAULT NULL,
  p_record_expense boolean DEFAULT false
)
RETURNS public.produce_purchases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_purchase_id uuid := COALESCE(p_purchase_id, gen_random_uuid());
  v_existing public.produce_purchases;
  v_purchase public.produce_purchases;
  v_supplier public.suppliers;
  v_item public.inventory;
  v_base_qty numeric;
  v_effective_qty numeric;
  v_gross numeric;
  v_adv_deduct numeric;
  v_net_payable numeric;
  v_paid numeric;
  v_balance_due numeric;
  v_status text;
  v_purchase_num text;
  v_old_stock numeric;
  v_old_cost numeric;
  v_new_cost numeric;
  v_cost_per_base numeric;
  v_expense_id uuid := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business_id AND b.owner_id = v_user_id)
    OR public.is_business_member(v_user_id, p_business_id)
    OR public.is_system_admin(v_user_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized to record purchases for this business';
  END IF;

  -- Idempotency guard for offline outbox replay
  SELECT * INTO v_existing FROM public.produce_purchases WHERE id = v_purchase_id;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF COALESCE(p_quantity, 0) <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF COALESCE(p_conversion_factor, 0) <= 0 THEN
    RAISE EXCEPTION 'Conversion factor must be greater than zero';
  END IF;

  IF COALESCE(p_unit_price, 0) < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  IF COALESCE(p_deduction_pct, 0) < 0 OR COALESCE(p_deduction_pct, 0) > 100 THEN
    RAISE EXCEPTION 'Deduction percentage must be between 0 and 100';
  END IF;

  SELECT * INTO v_supplier FROM public.suppliers WHERE id = p_supplier_id AND business_id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Farmer / supplier not found for this business';
  END IF;

  SELECT * INTO v_item FROM public.inventory WHERE id = p_inventory_item_id AND business_id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produce / inventory item not found for this business';
  END IF;

  v_base_qty := ROUND((p_quantity * p_conversion_factor)::numeric, 4);
  v_effective_qty := p_quantity * (1 - (COALESCE(p_deduction_pct, 0) / 100.0));
  v_gross := ROUND((v_effective_qty * p_unit_price)::numeric, 2);

  v_adv_deduct := LEAST(
    GREATEST(COALESCE(p_advance_deducted, 0), 0),
    GREATEST(COALESCE(v_supplier.advance_balance, 0), 0),
    v_gross
  );

  v_net_payable := GREATEST(0, ROUND((v_gross - v_adv_deduct)::numeric, 2));
  v_paid := LEAST(GREATEST(COALESCE(p_amount_paid, 0), 0), v_net_payable);
  v_balance_due := GREATEST(0, ROUND((v_net_payable - v_paid)::numeric, 2));

  IF v_balance_due = 0 AND (v_net_payable = 0 OR v_paid >= v_net_payable) THEN
    v_status := 'paid';
  ELSIF v_paid > 0 THEN
    v_status := 'partial';
  ELSE
    v_status := 'unpaid';
  END IF;

  v_purchase_num := COALESCE(
    NULLIF(TRIM(p_purchase_number), ''),
    'PP-' || TO_CHAR(COALESCE(p_purchase_date, CURRENT_DATE), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_purchase_id::text, 1, 5))
  );

  -- Optional single expense ledger record (uses 'produce_purchase' method so supplier credit trigger never double-counts)
  IF p_record_expense AND v_gross > 0 THEN
    INSERT INTO public.expenses (
      business_id,
      branch_id,
      user_id,
      supplier_id,
      description,
      amount,
      payment_method,
      category,
      expense_date,
      notes
    ) VALUES (
      p_business_id,
      p_branch_id,
      v_user_id,
      p_supplier_id,
      'Produce Purchase ' || v_purchase_num || ' - ' || v_item.name || ' (' || p_quantity || ' ' || p_unit_name || ')',
      v_gross,
      'produce_purchase',
      'Produce Purchases',
      COALESCE(p_purchase_date, CURRENT_DATE),
      p_notes
    )
    RETURNING id INTO v_expense_id;
  END IF;

  INSERT INTO public.produce_purchases (
    id,
    business_id,
    branch_id,
    supplier_id,
    inventory_item_id,
    purchase_number,
    purchase_date,
    quantity,
    unit_name,
    conversion_factor,
    base_quantity,
    unit_price,
    grade,
    deduction_pct,
    gross_amount,
    advance_deducted,
    net_payable,
    amount_paid,
    balance_due,
    payment_status,
    payment_method,
    expense_id,
    notes,
    created_by
  ) VALUES (
    v_purchase_id,
    p_business_id,
    p_branch_id,
    p_supplier_id,
    p_inventory_item_id,
    v_purchase_num,
    COALESCE(p_purchase_date, CURRENT_DATE),
    p_quantity,
    p_unit_name,
    p_conversion_factor,
    v_base_qty,
    p_unit_price,
    NULLIF(TRIM(COALESCE(p_grade, '')), ''),
    COALESCE(p_deduction_pct, 0),
    v_gross,
    v_adv_deduct,
    v_net_payable,
    v_paid,
    v_balance_due,
    v_status,
    COALESCE(p_payment_method, CASE WHEN v_paid > 0 THEN 'cash' ELSE 'credit' END),
    v_expense_id,
    NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    v_user_id
  )
  RETURNING * INTO v_purchase;

  -- Update inventory stock in base_unit and weighted-average cost_price
  v_old_stock := GREATEST(COALESCE(v_item.stock_quantity, 0), 0);
  v_old_cost := GREATEST(COALESCE(v_item.cost_price, 0), 0);
  v_cost_per_base := CASE WHEN v_base_qty > 0 THEN v_gross / v_base_qty ELSE 0 END;

  IF (v_old_stock + v_base_qty) > 0 THEN
    v_new_cost := ROUND((((v_old_stock * v_old_cost) + v_gross) / (v_old_stock + v_base_qty))::numeric, 2);
  ELSE
    v_new_cost := ROUND(v_cost_per_base::numeric, 2);
  END IF;

  UPDATE public.inventory
  SET
    stock_quantity = COALESCE(stock_quantity, 0) + v_base_qty,
    cost_price = v_new_cost,
    updated_at = now()
  WHERE id = p_inventory_item_id;

  -- Update supplier balances:
  -- Add full net_payable first if v_paid > 0 because inserting into supplier_payments triggers
  -- adjust_supplier_balance_from_payments() which subtracts v_paid, leaving exact +balance_due.
  UPDATE public.suppliers
  SET
    current_balance = COALESCE(current_balance, 0) + v_net_payable,
    advance_balance = GREATEST(0, COALESCE(advance_balance, 0) - v_adv_deduct),
    updated_at = now()
  WHERE id = p_supplier_id;

  IF v_paid > 0 THEN
    INSERT INTO public.supplier_payments (
      user_id,
      business_id,
      branch_id,
      supplier_id,
      produce_purchase_id,
      amount,
      payment_date,
      payment_method,
      reference_number,
      notes
    ) VALUES (
      v_user_id,
      p_business_id,
      p_branch_id,
      p_supplier_id,
      v_purchase.id,
      v_paid,
      COALESCE(p_purchase_date, CURRENT_DATE),
      COALESCE(NULLIF(p_payment_method, 'credit'), 'cash'),
      v_purchase_num,
      'Payment on produce purchase ' || v_purchase_num
    );
  END IF;

  RETURN v_purchase;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_produce_purchase(
  uuid, uuid, uuid, numeric, text, numeric, numeric, uuid, date, text, numeric, numeric, numeric, text, text, text, uuid, boolean
) TO authenticated;
