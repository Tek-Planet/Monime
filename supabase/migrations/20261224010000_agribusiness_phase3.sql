-- ============================================================================
-- MiBuks Agribusiness Expansion — Phase 3 Migration
-- Business Wallet & Payment Partner Integration (Monime & Flutterwave)
-- Additive, non-breaking schema extensions for:
--   1. business_wallets (per-business available/pending balances)
--   2. wallet_transactions (idempotent funding & payout ledger)
--   3. wallet_transaction_id links on supplier_payments & farmer_advances
--   4. Strict RBAC RLS (owner or 'wallet' page permission; server-only writes)
--   5. Atomic service_role RPCs with row-level locking (FOR UPDATE)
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

  IF to_regprocedure('public.user_has_page_access(uuid, uuid, text)') IS NULL
     AND to_regclass('public.organization_members') IS NOT NULL THEN
    EXECUTE $exec$
      CREATE FUNCTION public.user_has_page_access(_user_id uuid, _business_id uuid, _page text)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $fn$
        SELECT EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id = _business_id AND b.owner_id = _user_id
        ) OR EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.user_id = _user_id
            AND om.business_id = _business_id
            AND om.is_active = true
            AND _page = ANY(om.accessible_pages)
        );
      $fn$;
    $exec$;
  END IF;
END $$;

-- 1) Create business_wallets table
CREATE TABLE IF NOT EXISTS public.business_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'SLE',
  available_balance numeric NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  pending_balance numeric NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
  total_funded numeric NOT NULL DEFAULT 0 CHECK (total_funded >= 0),
  total_paid_out numeric NOT NULL DEFAULT 0 CHECK (total_paid_out >= 0),
  default_provider text NOT NULL DEFAULT 'monime'
    CHECK (default_provider IN ('monime', 'flutterwave')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS update_business_wallets_updated_at ON public.business_wallets;
CREATE TRIGGER update_business_wallets_updated_at
  BEFORE UPDATE ON public.business_wallets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Create wallet_transactions table
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.business_wallets(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  transaction_type text NOT NULL
    CHECK (transaction_type IN ('funding', 'payout', 'advance_payout', 'refund', 'fee', 'adjustment')),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount numeric NOT NULL CHECK (amount > 0),
  fee_amount numeric NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  currency text NOT NULL DEFAULT 'SLE',
  provider text NOT NULL DEFAULT 'monime'
    CHECK (provider IN ('monime', 'flutterwave', 'internal')),
  provider_reference text,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'confirmed', 'failed', 'cancelled')),
  supplier_id uuid NULL REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_payment_id uuid NULL REFERENCES public.supplier_payments(id) ON DELETE SET NULL,
  farmer_advance_id uuid NULL REFERENCES public.farmer_advances(id) ON DELETE SET NULL,
  recipient_name text,
  recipient_channel text CHECK (recipient_channel IS NULL OR recipient_channel IN ('mobile_money', 'bank_transfer')),
  recipient_account text,
  recipient_network_or_bank text,
  allocation_payload jsonb,
  description text,
  failure_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  initiated_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_business_created
  ON public.wallet_transactions(business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet_status
  ON public.wallet_transactions(wallet_id, status);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_provider_ref
  ON public.wallet_transactions(provider, provider_reference);

DROP TRIGGER IF EXISTS update_wallet_transactions_updated_at ON public.wallet_transactions;
CREATE TRIGGER update_wallet_transactions_updated_at
  BEFORE UPDATE ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3) Link supplier_payments & farmer_advances to wallet_transactions
ALTER TABLE public.supplier_payments
  ADD COLUMN IF NOT EXISTS wallet_transaction_id uuid NULL REFERENCES public.wallet_transactions(id) ON DELETE SET NULL;

ALTER TABLE public.farmer_advances
  ADD COLUMN IF NOT EXISTS wallet_transaction_id uuid NULL REFERENCES public.wallet_transactions(id) ON DELETE SET NULL;

-- 4) Strict RLS (SELECT only for Owner / 'wallet' capability / system admin; writes via service_role RPCs)
GRANT SELECT ON public.business_wallets TO authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;

ALTER TABLE public.business_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authorized users can view business wallet" ON public.business_wallets;
CREATE POLICY "Authorized users can view business wallet"
  ON public.business_wallets FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_wallets.business_id AND b.owner_id = auth.uid())
    OR public.user_has_page_access(auth.uid(), business_id, 'wallet')
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Authorized users can view wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Authorized users can view wallet transactions"
  ON public.wallet_transactions FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = wallet_transactions.business_id AND b.owner_id = auth.uid())
    OR public.user_has_page_access(auth.uid(), business_id, 'wallet')
    OR public.is_system_admin(auth.uid())
  );

-- 5) Atomic Server-Side RPCs (service_role only)

CREATE OR REPLACE FUNCTION public.ensure_business_wallet(
  p_business_id uuid,
  p_currency text DEFAULT 'SLE'
)
RETURNS public.business_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.business_wallets;
  v_norm_currency text := CASE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
    WHEN 'SLL' THEN 'SLE'
    ELSE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
  END;
BEGIN
  SELECT * INTO v_wallet FROM public.business_wallets WHERE business_id = p_business_id;
  IF FOUND THEN
    RETURN v_wallet;
  END IF;

  INSERT INTO public.business_wallets (business_id, currency)
  VALUES (p_business_id, v_norm_currency)
  ON CONFLICT (business_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.business_wallets WHERE business_id = p_business_id;
  RETURN v_wallet;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_create_funding_tx(
  p_business_id uuid,
  p_amount numeric,
  p_currency text DEFAULT 'SLE',
  p_provider text DEFAULT 'monime',
  p_idempotency_key text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.wallet_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.business_wallets;
  v_tx public.wallet_transactions;
  v_key text := COALESCE(NULLIF(TRIM(p_idempotency_key), ''), gen_random_uuid()::text);
  v_norm_currency text := CASE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
    WHEN 'SLL' THEN 'SLE'
    ELSE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
  END;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Funding amount must be greater than zero';
  END IF;

  SELECT * INTO v_tx FROM public.wallet_transactions WHERE idempotency_key = v_key;
  IF FOUND THEN
    RETURN v_tx;
  END IF;

  v_wallet := public.ensure_business_wallet(p_business_id, v_norm_currency);

  INSERT INTO public.wallet_transactions (
    wallet_id,
    business_id,
    transaction_type,
    direction,
    amount,
    currency,
    provider,
    idempotency_key,
    status,
    description,
    metadata,
    initiated_by
  ) VALUES (
    v_wallet.id,
    p_business_id,
    'funding',
    'credit',
    ROUND(p_amount::numeric, 2),
    v_norm_currency,
    CASE WHEN p_provider = 'flutterwave' THEN 'flutterwave' ELSE 'monime' END,
    v_key,
    'pending',
    COALESCE(NULLIF(TRIM(p_description), ''), 'Business wallet top-up'),
    COALESCE(p_metadata, '{}'::jsonb),
    p_initiated_by
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_confirm_funding(
  p_wallet_tx_id uuid,
  p_provider_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.wallet_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.wallet_transactions;
  v_wallet public.business_wallets;
BEGIN
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE id = p_wallet_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet transaction not found';
  END IF;

  IF v_tx.transaction_type <> 'funding' THEN
    RAISE EXCEPTION 'Transaction is not a funding record';
  END IF;

  IF v_tx.status = 'confirmed' THEN
    RETURN v_tx;
  END IF;

  SELECT * INTO v_wallet FROM public.business_wallets WHERE id = v_tx.wallet_id FOR UPDATE;

  UPDATE public.business_wallets
  SET
    available_balance = ROUND((available_balance + v_tx.amount)::numeric, 2),
    total_funded = ROUND((total_funded + v_tx.amount)::numeric, 2),
    updated_at = now()
  WHERE id = v_wallet.id;

  UPDATE public.wallet_transactions
  SET
    status = 'confirmed',
    provider_reference = COALESCE(NULLIF(TRIM(p_provider_reference), ''), provider_reference),
    metadata = COALESCE(metadata, '{}'::jsonb) || COALESCE(p_metadata, '{}'::jsonb),
    confirmed_at = now(),
    updated_at = now()
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_reserve_payout(
  p_business_id uuid,
  p_supplier_id uuid,
  p_amount numeric,
  p_fee_amount numeric DEFAULT 0,
  p_currency text DEFAULT 'SLE',
  p_provider text DEFAULT 'monime',
  p_transaction_type text DEFAULT 'payout',
  p_recipient_name text DEFAULT NULL,
  p_recipient_channel text DEFAULT 'mobile_money',
  p_recipient_account text DEFAULT NULL,
  p_recipient_network_or_bank text DEFAULT NULL,
  p_allocation_payload jsonb DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.wallet_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.business_wallets;
  v_tx public.wallet_transactions;
  v_amt numeric := ROUND(COALESCE(p_amount, 0)::numeric, 2);
  v_fee numeric := ROUND(GREATEST(COALESCE(p_fee_amount, 0), 0)::numeric, 2);
  v_total_debit numeric := v_amt + v_fee;
  v_key text := COALESCE(NULLIF(TRIM(p_idempotency_key), ''), gen_random_uuid()::text);
  v_type text := CASE WHEN p_transaction_type = 'advance_payout' THEN 'advance_payout' ELSE 'payout' END;
  v_norm_currency text := CASE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
    WHEN 'SLL' THEN 'SLE'
    ELSE UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'SLE'))
  END;
BEGIN
  IF v_amt <= 0 THEN
    RAISE EXCEPTION 'Payout amount must be greater than zero';
  END IF;

  -- Idempotency check
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE idempotency_key = v_key;
  IF FOUND THEN
    RETURN v_tx;
  END IF;

  v_wallet := public.ensure_business_wallet(p_business_id, v_norm_currency);

  -- Row-level lock to prevent race-condition overdrafts
  SELECT * INTO v_wallet FROM public.business_wallets WHERE id = v_wallet.id FOR UPDATE;

  IF v_wallet.available_balance < v_total_debit THEN
    RAISE EXCEPTION 'Insufficient wallet balance. Available: %, Required: %',
      v_wallet.available_balance, v_total_debit;
  END IF;

  UPDATE public.business_wallets
  SET
    available_balance = ROUND((available_balance - v_total_debit)::numeric, 2),
    pending_balance = ROUND((pending_balance + v_total_debit)::numeric, 2),
    updated_at = now()
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_transactions (
    wallet_id,
    business_id,
    branch_id,
    transaction_type,
    direction,
    amount,
    fee_amount,
    currency,
    provider,
    idempotency_key,
    status,
    supplier_id,
    recipient_name,
    recipient_channel,
    recipient_account,
    recipient_network_or_bank,
    allocation_payload,
    description,
    metadata,
    initiated_by
  ) VALUES (
    v_wallet.id,
    p_business_id,
    p_branch_id,
    v_type,
    'debit',
    v_amt,
    v_fee,
    v_norm_currency,
    CASE WHEN p_provider = 'flutterwave' THEN 'flutterwave' ELSE 'monime' END,
    v_key,
    'pending',
    p_supplier_id,
    NULLIF(TRIM(COALESCE(p_recipient_name, '')), ''),
    p_recipient_channel,
    NULLIF(TRIM(COALESCE(p_recipient_account, '')), ''),
    NULLIF(TRIM(COALESCE(p_recipient_network_or_bank, '')), ''),
    p_allocation_payload,
    COALESCE(NULLIF(TRIM(COALESCE(p_description, '')), ''), 'Wallet payout to farmer/supplier'),
    COALESCE(p_metadata, '{}'::jsonb),
    p_initiated_by
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_confirm_payout(
  p_wallet_tx_id uuid,
  p_provider_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.wallet_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.wallet_transactions;
  v_wallet public.business_wallets;
  v_total_debit numeric;
  v_has_payment_trigger boolean := false;
  v_payment_id uuid := NULL;
  v_advance_id uuid := NULL;
  v_alloc_item jsonb;
  v_purchase public.produce_purchases;
  v_cash_rem numeric;
  v_target_id uuid;
  v_target_amt numeric;
  v_apply numeric;
  v_single_purchase_id uuid := NULL;
  v_target_items jsonb := '[]'::jsonb;
  v_adv_num text;
BEGIN
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE id = p_wallet_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet transaction not found';
  END IF;

  IF v_tx.status = 'confirmed' THEN
    RETURN v_tx;
  END IF;

  IF v_tx.status IN ('failed', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot confirm a failed or cancelled payout';
  END IF;

  v_total_debit := ROUND((v_tx.amount + COALESCE(v_tx.fee_amount, 0))::numeric, 2);

  SELECT * INTO v_wallet FROM public.business_wallets WHERE id = v_tx.wallet_id FOR UPDATE;

  UPDATE public.business_wallets
  SET
    pending_balance = GREATEST(0, ROUND((pending_balance - v_total_debit)::numeric, 2)),
    total_paid_out = ROUND((total_paid_out + v_total_debit)::numeric, 2),
    updated_at = now()
  WHERE id = v_wallet.id;

  -- Record linked advance or payment ONLY upon confirmation
  IF v_tx.transaction_type = 'advance_payout' AND v_tx.supplier_id IS NOT NULL THEN
    v_advance_id := gen_random_uuid();
    v_adv_num := 'ADV-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_advance_id::text, 1, 5));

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
      wallet_transaction_id,
      created_by
    ) VALUES (
      v_advance_id,
      v_tx.business_id,
      v_tx.branch_id,
      v_tx.supplier_id,
      v_adv_num,
      CURRENT_DATE,
      v_tx.amount,
      0,
      v_tx.amount,
      'wallet',
      COALESCE(NULLIF(TRIM(p_provider_reference), ''), v_tx.provider_reference),
      v_tx.description,
      'active',
      'Disbursed via Business Wallet (' || v_tx.provider || ')',
      v_tx.id,
      v_tx.initiated_by
    );

    UPDATE public.suppliers
    SET
      advance_balance = COALESCE(advance_balance, 0) + v_tx.amount,
      updated_at = now()
    WHERE id = v_tx.supplier_id;

  ELSIF v_tx.transaction_type = 'payout' AND v_tx.supplier_id IS NOT NULL THEN
    v_payment_id := gen_random_uuid();

    SELECT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE c.relname = 'supplier_payments'
        AND NOT t.tgisinternal
        AND p.proname = 'adjust_supplier_balance_from_payments'
    ) INTO v_has_payment_trigger;

    -- Build allocation list from payload or FIFO fallback
    IF v_tx.allocation_payload IS NOT NULL AND jsonb_typeof(v_tx.allocation_payload) = 'array' AND jsonb_array_length(v_tx.allocation_payload) > 0 THEN
      v_target_items := v_tx.allocation_payload;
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
      WHERE pp.business_id = v_tx.business_id
        AND pp.supplier_id = v_tx.supplier_id
        AND pp.balance_due > 0;
    END IF;

    IF jsonb_array_length(v_target_items) = 1 THEN
      v_single_purchase_id := (v_target_items->0->>'produce_purchase_id')::uuid;
    END IF;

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
      notes,
      wallet_transaction_id
    ) VALUES (
      v_payment_id,
      COALESCE(v_tx.initiated_by, (SELECT owner_id FROM public.businesses WHERE id = v_tx.business_id)),
      v_tx.business_id,
      v_tx.branch_id,
      v_tx.supplier_id,
      v_single_purchase_id,
      v_tx.amount,
      CURRENT_DATE,
      COALESCE(v_tx.recipient_channel, 'mobile_money'),
      COALESCE(NULLIF(TRIM(p_provider_reference), ''), v_tx.provider_reference),
      'Business Wallet payout via ' || v_tx.provider,
      v_tx.id
    );

    -- Apply allocations to produce_purchases
    v_cash_rem := v_tx.amount;
    FOR v_alloc_item IN SELECT * FROM jsonb_array_elements(v_target_items) LOOP
      EXIT WHEN v_cash_rem <= 0;
      v_target_id := (v_alloc_item->>'produce_purchase_id')::uuid;
      v_target_amt := GREATEST(COALESCE((v_alloc_item->>'amount')::numeric, 0), 0);

      SELECT * INTO v_purchase
      FROM public.produce_purchases
      WHERE id = v_target_id AND business_id = v_tx.business_id AND supplier_id = v_tx.supplier_id
      FOR UPDATE;

      IF NOT FOUND OR v_purchase.balance_due <= 0 OR v_target_amt <= 0 THEN
        CONTINUE;
      END IF;

      v_apply := LEAST(v_target_amt, v_purchase.balance_due, v_cash_rem);
      IF v_apply <= 0 THEN
        CONTINUE;
      END IF;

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
        v_tx.business_id,
        v_tx.supplier_id,
        v_purchase.id,
        v_payment_id,
        'payment',
        v_apply,
        'Wallet payout via ' || v_tx.provider,
        v_tx.initiated_by
      );

      UPDATE public.produce_purchases
      SET
        amount_paid = ROUND((amount_paid + v_apply)::numeric, 2),
        balance_due = GREATEST(0, ROUND((balance_due - v_apply)::numeric, 2)),
        payment_status = CASE
          WHEN GREATEST(0, ROUND((balance_due - v_apply)::numeric, 2)) = 0 THEN 'paid'
          ELSE 'partial'
        END,
        updated_at = now()
      WHERE id = v_purchase.id;

      v_cash_rem := GREATEST(0, ROUND((v_cash_rem - v_apply)::numeric, 2));
    END LOOP;

    -- Subtract from supplier balance if legacy trigger is missing
    IF NOT v_has_payment_trigger THEN
      UPDATE public.suppliers
      SET
        current_balance = GREATEST(0, COALESCE(current_balance, 0) - v_tx.amount),
        updated_at = now()
      WHERE id = v_tx.supplier_id;
    END IF;
  END IF;

  UPDATE public.wallet_transactions
  SET
    status = 'confirmed',
    provider_reference = COALESCE(NULLIF(TRIM(p_provider_reference), ''), provider_reference),
    supplier_payment_id = COALESCE(v_payment_id, supplier_payment_id),
    farmer_advance_id = COALESCE(v_advance_id, farmer_advance_id),
    metadata = COALESCE(metadata, '{}'::jsonb) || COALESCE(p_metadata, '{}'::jsonb),
    confirmed_at = now(),
    updated_at = now()
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_fail_payout(
  p_wallet_tx_id uuid,
  p_reason text DEFAULT NULL,
  p_status text DEFAULT 'failed'
)
RETURNS public.wallet_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.wallet_transactions;
  v_wallet public.business_wallets;
  v_total_debit numeric;
  v_target_status text := CASE WHEN p_status = 'cancelled' THEN 'cancelled' ELSE 'failed' END;
BEGIN
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE id = p_wallet_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet transaction not found';
  END IF;

  IF v_tx.status IN ('confirmed', 'failed', 'cancelled') THEN
    RETURN v_tx;
  END IF;

  IF v_tx.direction = 'debit' THEN
    v_total_debit := ROUND((v_tx.amount + COALESCE(v_tx.fee_amount, 0))::numeric, 2);
    SELECT * INTO v_wallet FROM public.business_wallets WHERE id = v_tx.wallet_id FOR UPDATE;

    UPDATE public.business_wallets
    SET
      pending_balance = GREATEST(0, ROUND((pending_balance - v_total_debit)::numeric, 2)),
      available_balance = ROUND((available_balance + v_total_debit)::numeric, 2),
      updated_at = now()
    WHERE id = v_wallet.id;
  END IF;

  UPDATE public.wallet_transactions
  SET
    status = v_target_status,
    failure_reason = NULLIF(TRIM(COALESCE(p_reason, '')), ''),
    updated_at = now()
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

-- Restrict balance-mutating RPCs strictly to service_role
REVOKE EXECUTE ON FUNCTION public.ensure_business_wallet(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_create_funding_tx(uuid, numeric, text, text, text, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_confirm_funding(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_reserve_payout(uuid, uuid, numeric, numeric, text, text, text, text, text, text, text, jsonb, uuid, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_confirm_payout(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_fail_payout(uuid, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ensure_business_wallet(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_create_funding_tx(uuid, numeric, text, text, text, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_confirm_funding(uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_reserve_payout(uuid, uuid, numeric, numeric, text, text, text, text, text, text, text, jsonb, uuid, text, text, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_confirm_payout(uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_fail_payout(uuid, text, text) TO service_role;
