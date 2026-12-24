-- ============================================================================
-- MiBuks Agribusiness Expansion — Phase 2 Migration
-- Partial Payments, Batch Settlements & Farmer Advances
-- Additive, non-breaking schema extensions for:
--   1. farmer_advances (cash/external/wallet advances issued to farmers)
--   2. purchase_payment_allocations (links payments & advances to deliveries)
--   3. record_farmer_advance RPC (idempotent, updates suppliers.advance_balance)
--   4. settle_produce_purchases RPC (single or batch FIFO/manual + advance apply)
--   5. record_produce_purchase RPC upgrade (records advance & payment allocations)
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

-- 1) Create farmer_advances table
CREATE TABLE IF NOT EXISTS public.farmer_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  advance_number text NOT NULL,
  advance_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL CHECK (amount > 0),
  amount_recovered numeric NOT NULL DEFAULT 0 CHECK (amount_recovered >= 0),
  remaining_balance numeric NOT NULL CHECK (remaining_balance >= 0),
  disbursement_method text NOT NULL DEFAULT 'cash'
    CHECK (disbursement_method IN ('cash', 'mobile_money', 'bank_transfer', 'cheque', 'wallet')),
  reference_number text,
  purpose text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'partially_recovered', 'recovered', 'voided')),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_farmer_advances_business_date
  ON public.farmer_advances(business_id, advance_date DESC);

CREATE INDEX IF NOT EXISTS idx_farmer_advances_supplier_status
  ON public.farmer_advances(supplier_id, status, advance_date ASC);

DROP TRIGGER IF EXISTS update_farmer_advances_updated_at ON public.farmer_advances;
CREATE TRIGGER update_farmer_advances_updated_at
  BEFORE UPDATE ON public.farmer_advances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Create purchase_payment_allocations table
CREATE TABLE IF NOT EXISTS public.purchase_payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  produce_purchase_id uuid NOT NULL REFERENCES public.produce_purchases(id) ON DELETE CASCADE,
  supplier_payment_id uuid NULL REFERENCES public.supplier_payments(id) ON DELETE SET NULL,
  farmer_advance_id uuid NULL REFERENCES public.farmer_advances(id) ON DELETE SET NULL,
  allocation_type text NOT NULL CHECK (allocation_type IN ('payment', 'advance_deduction')),
  amount numeric NOT NULL CHECK (amount > 0),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_allocations_purchase
  ON public.purchase_payment_allocations(produce_purchase_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_allocations_supplier
  ON public.purchase_payment_allocations(supplier_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_allocations_payment
  ON public.purchase_payment_allocations(supplier_payment_id);

CREATE INDEX IF NOT EXISTS idx_allocations_advance
  ON public.purchase_payment_allocations(farmer_advance_id);

-- 3) Grants & RLS Policies
GRANT SELECT, INSERT, UPDATE, DELETE ON public.farmer_advances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_payment_allocations TO authenticated;

ALTER TABLE public.farmer_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_payment_allocations ENABLE ROW LEVEL SECURITY;

-- farmer_advances policies
DROP POLICY IF EXISTS "Business members can view farmer advances" ON public.farmer_advances;
CREATE POLICY "Business members can view farmer advances"
  ON public.farmer_advances FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = farmer_advances.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can insert farmer advances" ON public.farmer_advances;
CREATE POLICY "Business members can insert farmer advances"
  ON public.farmer_advances FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = farmer_advances.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can update farmer advances" ON public.farmer_advances;
CREATE POLICY "Business members can update farmer advances"
  ON public.farmer_advances FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = farmer_advances.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can delete farmer advances" ON public.farmer_advances;
CREATE POLICY "Business members can delete farmer advances"
  ON public.farmer_advances FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = farmer_advances.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

-- purchase_payment_allocations policies
DROP POLICY IF EXISTS "Business members can view payment allocations" ON public.purchase_payment_allocations;
CREATE POLICY "Business members can view payment allocations"
  ON public.purchase_payment_allocations FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = purchase_payment_allocations.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can insert payment allocations" ON public.purchase_payment_allocations;
CREATE POLICY "Business members can insert payment allocations"
  ON public.purchase_payment_allocations FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = purchase_payment_allocations.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can update payment allocations" ON public.purchase_payment_allocations;
CREATE POLICY "Business members can update payment allocations"
  ON public.purchase_payment_allocations FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = purchase_payment_allocations.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Business members can delete payment allocations" ON public.purchase_payment_allocations;
CREATE POLICY "Business members can delete payment allocations"
  ON public.purchase_payment_allocations FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = purchase_payment_allocations.business_id AND b.owner_id = auth.uid())
    OR public.is_business_member(auth.uid(), business_id)
    OR public.is_system_admin(auth.uid())
  );

-- 4) Atomic RPC: record_farmer_advance
-- Records a farmer advance and increments suppliers.advance_balance without creating an expense row.
CREATE OR REPLACE FUNCTION public.record_farmer_advance(
  p_business_id uuid,
  p_supplier_id uuid,
  p_amount numeric,
  p_branch_id uuid DEFAULT NULL,
  p_advance_date date DEFAULT CURRENT_DATE,
  p_disbursement_method text DEFAULT 'cash',
  p_reference_number text DEFAULT NULL,
  p_purpose text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_advance_number text DEFAULT NULL,
  p_advance_id uuid DEFAULT NULL
)
RETURNS public.farmer_advances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_advance_id uuid := COALESCE(p_advance_id, gen_random_uuid());
  v_existing public.farmer_advances;
  v_advance public.farmer_advances;
  v_supplier public.suppliers;
  v_adv_num text;
  v_method text := COALESCE(NULLIF(TRIM(p_disbursement_method), ''), 'cash');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business_id AND b.owner_id = v_user_id)
    OR public.is_business_member(v_user_id, p_business_id)
    OR public.is_system_admin(v_user_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized to record advances for this business';
  END IF;

  -- Idempotency guard for offline outbox replay
  SELECT * INTO v_existing FROM public.farmer_advances WHERE id = v_advance_id;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF COALESCE(p_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Advance amount must be greater than zero';
  END IF;

  IF v_method NOT IN ('cash', 'mobile_money', 'bank_transfer', 'cheque', 'wallet') THEN
    RAISE EXCEPTION 'Invalid disbursement method: %', v_method;
  END IF;

  SELECT * INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Farmer / supplier not found for this business';
  END IF;

  v_adv_num := COALESCE(
    NULLIF(TRIM(p_advance_number), ''),
    'ADV-' || TO_CHAR(COALESCE(p_advance_date, CURRENT_DATE), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_advance_id::text, 1, 5))
  );

  INSERT INTO public.farmer_advances (
    id,
    business_id,
    branch_id,
    supplier_id,
    advance_number,
    advance_date,
    amount,
    amount_recovered,
    remaining_balance,
    disbursement_method,
    reference_number,
    purpose,
    status,
    notes,
    created_by
  ) VALUES (
    v_advance_id,
    p_business_id,
    p_branch_id,
    p_supplier_id,
    v_adv_num,
    COALESCE(p_advance_date, CURRENT_DATE),
    ROUND(p_amount::numeric, 2),
    0,
    ROUND(p_amount::numeric, 2),
    v_method,
    NULLIF(TRIM(COALESCE(p_reference_number, '')), ''),
    NULLIF(TRIM(COALESCE(p_purpose, '')), ''),
    'active',
    NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    v_user_id
  )
  RETURNING * INTO v_advance;

  UPDATE public.suppliers
  SET
    advance_balance = COALESCE(advance_balance, 0) + ROUND(p_amount::numeric, 2),
    updated_at = now()
  WHERE id = p_supplier_id;

  RETURN v_advance;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_farmer_advance(
  uuid, uuid, numeric, uuid, date, text, text, text, text, text, uuid
) TO authenticated;

-- 5) Atomic RPC: settle_produce_purchases
-- Settles one or multiple unpaid/partial produce purchases using cash/external payment
-- and/or existing farmer advance balance, via manual allocations or automatic FIFO.
-- Never creates duplicate expenses rows.
CREATE OR REPLACE FUNCTION public.settle_produce_purchases(
  p_business_id uuid,
  p_supplier_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_payment_amount numeric DEFAULT 0,
  p_advance_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_reference_number text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_allocations jsonb DEFAULT NULL,
  p_payment_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_payment_id uuid := COALESCE(p_payment_id, gen_random_uuid());
  v_supplier public.suppliers;
  v_has_payment_trigger boolean := false;
  v_cash_amount numeric := ROUND(GREATEST(COALESCE(p_payment_amount, 0), 0)::numeric, 2);
  v_adv_amount numeric := ROUND(GREATEST(COALESCE(p_advance_amount, 0), 0)::numeric, 2);
  v_total_requested numeric;
  v_cash_remaining numeric;
  v_adv_remaining numeric;
  v_actual_cash_applied numeric := 0;
  v_actual_adv_applied numeric := 0;
  v_created_payment_id uuid := NULL;
  v_single_purchase_id uuid := NULL;
  v_alloc_count int := 0;
  v_alloc_summary jsonb := '[]'::jsonb;
  v_purchase public.produce_purchases;
  v_adv public.farmer_advances;
  v_alloc_row jsonb;
  v_target_id uuid;
  v_target_amt numeric;
  v_apply_total numeric;
  v_apply_adv numeric;
  v_apply_cash numeric;
  v_adv_take numeric;
  v_new_paid numeric;
  v_new_adv_deducted numeric;
  v_new_balance numeric;
  v_new_status text;
  v_adv_new_rec numeric;
  v_adv_new_rem numeric;
  v_adv_new_status text;
  v_method text := COALESCE(NULLIF(TRIM(p_payment_method), ''), 'cash');
  v_target_items jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business_id AND b.owner_id = v_user_id)
    OR public.is_business_member(v_user_id, p_business_id)
    OR public.is_system_admin(v_user_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized to settle purchases for this business';
  END IF;

  -- Idempotency check if payment_id was already recorded
  IF p_payment_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.supplier_payments WHERE id = p_payment_id) THEN
    RETURN jsonb_build_object(
      'payment_id', p_payment_id,
      'already_processed', true
    );
  END IF;

  v_total_requested := v_cash_amount + v_adv_amount;
  IF v_total_requested <= 0 THEN
    RAISE EXCEPTION 'Enter a payment amount or advance deduction greater than zero';
  END IF;

  SELECT * INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Farmer / supplier not found for this business';
  END IF;

  -- Cap advance deduction at available supplier advance_balance
  v_adv_amount := LEAST(v_adv_amount, GREATEST(COALESCE(v_supplier.advance_balance, 0), 0));

  -- Check if legacy trigger adjust_supplier_balance_from_payments is installed
  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE c.relname = 'supplier_payments'
      AND NOT t.tgisinternal
      AND p.proname = 'adjust_supplier_balance_from_payments'
  ) INTO v_has_payment_trigger;

  -- Build ordered list of target allocations (manual or FIFO)
  IF p_allocations IS NOT NULL AND jsonb_typeof(p_allocations) = 'array' AND jsonb_array_length(p_allocations) > 0 THEN
    v_target_items := p_allocations;
  ELSE
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object('produce_purchase_id', pp.id, 'amount', pp.balance_due)
        ORDER BY pp.purchase_date ASC, pp.created_at ASC
      ),
      '[]'::jsonb
    )
    INTO v_target_items
    FROM public.produce_purchases pp
    WHERE pp.business_id = p_business_id
      AND pp.supplier_id = p_supplier_id
      AND pp.balance_due > 0;
  END IF;

  IF jsonb_array_length(v_target_items) = 0 THEN
    RAISE EXCEPTION 'No unpaid produce purchases found for this farmer';
  END IF;

  -- Detect if this is a single-purchase settlement to populate supplier_payments.produce_purchase_id
  IF jsonb_array_length(v_target_items) = 1 THEN
    v_single_purchase_id := (v_target_items->0->>'produce_purchase_id')::uuid;
  END IF;

  -- Insert supplier_payments record upfront only if we know we will apply cash;
  -- we compute actual cash applied after capping against selected unpaid balances.
  v_cash_remaining := v_cash_amount;
  v_adv_remaining := v_adv_amount;

  -- Pre-pass: insert payment row if cash > 0 using total allocatable cap (safe even for single/partial)
  DECLARE
    v_allocatable_total numeric := 0;
    v_planned_cash numeric := 0;
    v_planned_adv numeric := 0;
  BEGIN
    FOR v_alloc_row IN SELECT * FROM jsonb_array_elements(v_target_items) LOOP
      v_target_id := (v_alloc_row->>'produce_purchase_id')::uuid;
      v_target_amt := GREATEST(COALESCE((v_alloc_row->>'amount')::numeric, 0), 0);
      SELECT * INTO v_purchase
      FROM public.produce_purchases
      WHERE id = v_target_id
        AND business_id = p_business_id
        AND supplier_id = p_supplier_id;
      IF FOUND AND v_purchase.balance_due > 0 THEN
        v_allocatable_total := v_allocatable_total + LEAST(v_target_amt, v_purchase.balance_due);
      END IF;
    END LOOP;

    IF v_allocatable_total <= 0 THEN
      RAISE EXCEPTION 'Selected purchases have no remaining balance due';
    END IF;

    v_planned_adv := LEAST(v_adv_remaining, v_allocatable_total);
    v_planned_cash := LEAST(v_cash_remaining, GREATEST(0, v_allocatable_total - v_planned_adv));
    v_adv_remaining := v_planned_adv;
    v_cash_remaining := v_planned_cash;

    IF v_planned_cash > 0 THEN
      v_created_payment_id := v_payment_id;
      INSERT INTO public.supplier_payments (
        id,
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
        v_created_payment_id,
        v_user_id,
        p_business_id,
        p_branch_id,
        p_supplier_id,
        v_single_purchase_id,
        v_planned_cash,
        COALESCE(p_payment_date, CURRENT_DATE),
        v_method,
        NULLIF(TRIM(COALESCE(p_reference_number, '')), ''),
        COALESCE(
          NULLIF(TRIM(COALESCE(p_notes, '')), ''),
          CASE
            WHEN v_single_purchase_id IS NOT NULL THEN 'Settlement on produce purchase'
            ELSE 'Batch settlement on produce purchases'
          END
        )
      );
    END IF;
  END;

  -- Main allocation pass: lock purchases and apply advance first, then cash payment
  FOR v_alloc_row IN SELECT * FROM jsonb_array_elements(v_target_items) LOOP
    EXIT WHEN (v_adv_remaining + v_cash_remaining) <= 0;

    v_target_id := (v_alloc_row->>'produce_purchase_id')::uuid;
    v_target_amt := GREATEST(COALESCE((v_alloc_row->>'amount')::numeric, 0), 0);

    SELECT * INTO v_purchase
    FROM public.produce_purchases
    WHERE id = v_target_id
      AND business_id = p_business_id
      AND supplier_id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND OR v_purchase.balance_due <= 0 OR v_target_amt <= 0 THEN
      CONTINUE;
    END IF;

    v_apply_total := LEAST(v_target_amt, v_purchase.balance_due, v_adv_remaining + v_cash_remaining);
    IF v_apply_total <= 0 THEN
      CONTINUE;
    END IF;

    v_apply_adv := LEAST(v_adv_remaining, v_apply_total);
    v_apply_cash := LEAST(v_cash_remaining, GREATEST(0, v_apply_total - v_apply_adv));

    -- FIFO consume active farmer_advances rows for v_apply_adv
    IF v_apply_adv > 0 THEN
      DECLARE
        v_adv_left_for_purchase numeric := v_apply_adv;
        v_adv_consumed_from_rows numeric := 0;
      BEGIN
        FOR v_adv IN
          SELECT *
          FROM public.farmer_advances
          WHERE business_id = p_business_id
            AND supplier_id = p_supplier_id
            AND status IN ('active', 'partially_recovered')
            AND remaining_balance > 0
          ORDER BY advance_date ASC, created_at ASC
          FOR UPDATE
        LOOP
          EXIT WHEN v_adv_left_for_purchase <= 0;

          v_adv_take := LEAST(v_adv.remaining_balance, v_adv_left_for_purchase);
          v_adv_new_rec := ROUND((v_adv.amount_recovered + v_adv_take)::numeric, 2);
          v_adv_new_rem := GREATEST(0, ROUND((v_adv.remaining_balance - v_adv_take)::numeric, 2));
          v_adv_new_status := CASE WHEN v_adv_new_rem = 0 THEN 'recovered' ELSE 'partially_recovered' END;

          UPDATE public.farmer_advances
          SET
            amount_recovered = v_adv_new_rec,
            remaining_balance = v_adv_new_rem,
            status = v_adv_new_status,
            updated_at = now()
          WHERE id = v_adv.id;

          INSERT INTO public.purchase_payment_allocations (
            business_id,
            supplier_id,
            produce_purchase_id,
            farmer_advance_id,
            allocation_type,
            amount,
            notes,
            created_by
          ) VALUES (
            p_business_id,
            p_supplier_id,
            v_purchase.id,
            v_adv.id,
            'advance_deduction',
            v_adv_take,
            'Advance ' || v_adv.advance_number || ' applied to ' || v_purchase.purchase_number,
            v_user_id
          );

          v_adv_consumed_from_rows := v_adv_consumed_from_rows + v_adv_take;
          v_adv_left_for_purchase := GREATEST(0, ROUND((v_adv_left_for_purchase - v_adv_take)::numeric, 2));
        END LOOP;

        -- If supplier had pre-Phase-2 advance_balance without farmer_advances rows, still log allocation
        IF v_adv_left_for_purchase > 0 THEN
          INSERT INTO public.purchase_payment_allocations (
            business_id,
            supplier_id,
            produce_purchase_id,
            farmer_advance_id,
            allocation_type,
            amount,
            notes,
            created_by
          ) VALUES (
            p_business_id,
            p_supplier_id,
            v_purchase.id,
            NULL,
            'advance_deduction',
            v_adv_left_for_purchase,
            'Advance balance applied to ' || v_purchase.purchase_number,
            v_user_id
          );
        END IF;
      END;
    END IF;

    -- Log cash payment allocation
    IF v_apply_cash > 0 AND v_created_payment_id IS NOT NULL THEN
      INSERT INTO public.purchase_payment_allocations (
        business_id,
        supplier_id,
        produce_purchase_id,
        supplier_payment_id,
        allocation_type,
        amount,
        notes,
        created_by
      ) VALUES (
        p_business_id,
        p_supplier_id,
        v_purchase.id,
        v_created_payment_id,
        'payment',
        v_apply_cash,
        NULLIF(TRIM(COALESCE(p_notes, '')), ''),
        v_user_id
      );
    END IF;

    -- Update produce_purchase balances & status
    v_new_adv_deducted := ROUND((v_purchase.advance_deducted + v_apply_adv)::numeric, 2);
    v_new_paid := ROUND((v_purchase.amount_paid + v_apply_cash)::numeric, 2);
    v_new_balance := GREATEST(0, ROUND((v_purchase.balance_due - v_apply_adv - v_apply_cash)::numeric, 2));
    v_new_status := CASE
      WHEN v_new_balance = 0 THEN 'paid'
      WHEN (v_new_paid > 0 OR v_new_adv_deducted > 0) THEN 'partial'
      ELSE 'unpaid'
    END;

    UPDATE public.produce_purchases
    SET
      advance_deducted = v_new_adv_deducted,
      net_payable = GREATEST(0, ROUND((v_purchase.gross_amount - v_new_adv_deducted)::numeric, 2)),
      amount_paid = v_new_paid,
      balance_due = v_new_balance,
      payment_status = v_new_status,
      updated_at = now()
    WHERE id = v_purchase.id;

    v_adv_remaining := GREATEST(0, ROUND((v_adv_remaining - v_apply_adv)::numeric, 2));
    v_cash_remaining := GREATEST(0, ROUND((v_cash_remaining - v_apply_cash)::numeric, 2));
    v_actual_adv_applied := v_actual_adv_applied + v_apply_adv;
    v_actual_cash_applied := v_actual_cash_applied + v_apply_cash;
    v_alloc_count := v_alloc_count + 1;

    v_alloc_summary := v_alloc_summary || jsonb_build_object(
      'produce_purchase_id', v_purchase.id,
      'purchase_number', v_purchase.purchase_number,
      'advance_applied', v_apply_adv,
      'cash_applied', v_apply_cash,
      'new_balance_due', v_new_balance,
      'payment_status', v_new_status
    );
  END LOOP;

  -- Update supplier balances:
  -- Subtract v_actual_adv_applied from both advance_balance and current_balance.
  -- Only subtract v_actual_cash_applied from current_balance if the trigger isn't installed.
  UPDATE public.suppliers
  SET
    advance_balance = GREATEST(0, COALESCE(advance_balance, 0) - v_actual_adv_applied),
    current_balance = GREATEST(
      0,
      COALESCE(current_balance, 0)
      - v_actual_adv_applied
      - CASE WHEN v_has_payment_trigger THEN 0 ELSE v_actual_cash_applied END
    ),
    updated_at = now()
  WHERE id = p_supplier_id;

  RETURN jsonb_build_object(
    'payment_id', v_created_payment_id,
    'cash_applied', v_actual_cash_applied,
    'advance_applied', v_actual_adv_applied,
    'total_applied', v_actual_cash_applied + v_actual_adv_applied,
    'purchases_updated', v_alloc_count,
    'allocations', v_alloc_summary
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.settle_produce_purchases(
  uuid, uuid, uuid, date, numeric, numeric, text, text, text, jsonb, uuid
) TO authenticated;

-- 6) Upgrade record_produce_purchase RPC so intake advance/payment deductions also create
--    FIFO farmer_advances recovery updates and purchase_payment_allocations audit rows.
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
  v_adv public.farmer_advances;
  v_has_payment_trigger boolean := false;
  v_payment_id uuid := gen_random_uuid();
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
  v_adv_left numeric;
  v_adv_take numeric;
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

  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE c.relname = 'supplier_payments'
      AND NOT t.tgisinternal
      AND p.proname = 'adjust_supplier_balance_from_payments'
  ) INTO v_has_payment_trigger;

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
  ELSIF v_paid > 0 OR v_adv_deduct > 0 THEN
    v_status := 'partial';
  ELSE
    v_status := 'unpaid';
  END IF;

  v_purchase_num := COALESCE(
    NULLIF(TRIM(p_purchase_number), ''),
    'PP-' || TO_CHAR(COALESCE(p_purchase_date, CURRENT_DATE), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_purchase_id::text, 1, 5))
  );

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

  -- FIFO consume active farmer_advances rows if v_adv_deduct > 0
  IF v_adv_deduct > 0 THEN
    v_adv_left := v_adv_deduct;
    FOR v_adv IN
      SELECT *
      FROM public.farmer_advances
      WHERE business_id = p_business_id
        AND supplier_id = p_supplier_id
        AND status IN ('active', 'partially_recovered')
        AND remaining_balance > 0
      ORDER BY advance_date ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_adv_left <= 0;

      v_adv_take := LEAST(v_adv.remaining_balance, v_adv_left);
      UPDATE public.farmer_advances
      SET
        amount_recovered = ROUND((amount_recovered + v_adv_take)::numeric, 2),
        remaining_balance = GREATEST(0, ROUND((remaining_balance - v_adv_take)::numeric, 2)),
        status = CASE WHEN GREATEST(0, ROUND((remaining_balance - v_adv_take)::numeric, 2)) = 0 THEN 'recovered' ELSE 'partially_recovered' END,
        updated_at = now()
      WHERE id = v_adv.id;

      INSERT INTO public.purchase_payment_allocations (
        business_id,
        supplier_id,
        produce_purchase_id,
        farmer_advance_id,
        allocation_type,
        amount,
        notes,
        created_by
      ) VALUES (
        p_business_id,
        p_supplier_id,
        v_purchase.id,
        v_adv.id,
        'advance_deduction',
        v_adv_take,
        'Advance ' || v_adv.advance_number || ' deducted at intake on ' || v_purchase_num,
        v_user_id
      );

      v_adv_left := GREATEST(0, ROUND((v_adv_left - v_adv_take)::numeric, 2));
    END LOOP;

    IF v_adv_left > 0 THEN
      INSERT INTO public.purchase_payment_allocations (
        business_id,
        supplier_id,
        produce_purchase_id,
        farmer_advance_id,
        allocation_type,
        amount,
        notes,
        created_by
      ) VALUES (
        p_business_id,
        p_supplier_id,
        v_purchase.id,
        NULL,
        'advance_deduction',
        v_adv_left,
        'Advance balance deducted at intake on ' || v_purchase_num,
        v_user_id
      );
    END IF;
  END IF;

  -- Update supplier balances safely whether or not payment trigger is installed
  UPDATE public.suppliers
  SET
    current_balance = COALESCE(current_balance, 0)
      + CASE WHEN v_has_payment_trigger THEN v_net_payable ELSE v_balance_due END,
    advance_balance = GREATEST(0, COALESCE(advance_balance, 0) - v_adv_deduct),
    updated_at = now()
  WHERE id = p_supplier_id;

  IF v_paid > 0 THEN
    INSERT INTO public.supplier_payments (
      id,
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
      v_payment_id,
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

    INSERT INTO public.purchase_payment_allocations (
      business_id,
      supplier_id,
      produce_purchase_id,
      supplier_payment_id,
      allocation_type,
      amount,
      notes,
      created_by
    ) VALUES (
      p_business_id,
      p_supplier_id,
      v_purchase.id,
      v_payment_id,
      'payment',
      v_paid,
      'Paid at intake on ' || v_purchase_num,
      v_user_id
    );
  END IF;

  RETURN v_purchase;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_produce_purchase(
  uuid, uuid, uuid, numeric, text, numeric, numeric, uuid, date, text, numeric, numeric, numeric, text, text, text, uuid, boolean
) TO authenticated;
