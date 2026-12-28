-- ============================================================================
-- MiBuks Agribusiness Expansion — Phase 4 Migration
-- Production / Processing Batches & Agribusiness Reporting Support
-- Additive, non-breaking schema extensions for:
--   1. production_batches (batch header, cost breakdown, yield tracking)
--   2. production_inputs (raw materials consumed from inventory)
--   3. production_outputs (finished goods added to inventory with unit cost)
--   4. Atomic record_production_batch RPC with row-level locking & weighted-avg cost
--   5. Business-scoped RLS policies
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

-- 1) production_batches
CREATE TABLE IF NOT EXISTS public.production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  batch_number text NOT NULL,
  batch_date date NOT NULL DEFAULT CURRENT_DATE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  raw_input_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (raw_input_cost >= 0),
  milling_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (milling_cost >= 0),
  labor_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (labor_cost >= 0),
  fuel_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (fuel_cost >= 0),
  packaging_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
  other_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  processing_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (processing_cost >= 0),
  total_batch_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (total_batch_cost >= 0),
  total_input_qty numeric(14, 4) NOT NULL DEFAULT 0 CHECK (total_input_qty >= 0),
  total_output_qty numeric(14, 4) NOT NULL DEFAULT 0 CHECK (total_output_qty >= 0),
  yield_pct numeric(8, 2) NOT NULL DEFAULT 0 CHECK (yield_pct >= 0),
  expense_id uuid NULL REFERENCES public.expenses(id) ON DELETE SET NULL,
  notes text NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_production_batches_business_date
  ON public.production_batches (business_id, batch_date DESC);

CREATE INDEX IF NOT EXISTS idx_production_batches_branch
  ON public.production_batches (branch_id);

DROP TRIGGER IF EXISTS trg_production_batches_updated_at ON public.production_batches;
CREATE TRIGGER trg_production_batches_updated_at
  BEFORE UPDATE ON public.production_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 2) production_inputs
CREATE TABLE IF NOT EXISTS public.production_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory(id) ON DELETE RESTRICT,
  quantity numeric(14, 4) NOT NULL CHECK (quantity > 0),
  unit_name text NOT NULL DEFAULT 'kg',
  unit_cost numeric(14, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_production_inputs_batch
  ON public.production_inputs (batch_id);

CREATE INDEX IF NOT EXISTS idx_production_inputs_item
  ON public.production_inputs (inventory_item_id);

-- 3) production_outputs
CREATE TABLE IF NOT EXISTS public.production_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory(id) ON DELETE RESTRICT,
  quantity numeric(14, 4) NOT NULL CHECK (quantity > 0),
  unit_name text NOT NULL DEFAULT 'kg',
  allocated_cost numeric(14, 2) NOT NULL DEFAULT 0 CHECK (allocated_cost >= 0),
  unit_cost numeric(14, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_production_outputs_batch
  ON public.production_outputs (batch_id);

CREATE INDEX IF NOT EXISTS idx_production_outputs_item
  ON public.production_outputs (inventory_item_id);

-- 4) Enable RLS & policies
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_outputs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view production_batches for their business" ON public.production_batches;
CREATE POLICY "Users can view production_batches for their business"
  ON public.production_batches
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_batches.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_batches.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert production_batches for their business" ON public.production_batches;
CREATE POLICY "Users can insert production_batches for their business"
  ON public.production_batches
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_batches.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_batches.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can update production_batches for their business" ON public.production_batches;
CREATE POLICY "Users can update production_batches for their business"
  ON public.production_batches
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_batches.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_batches.business_id)
    OR public.is_system_admin(auth.uid())
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_batches.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_batches.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete production_batches for their business" ON public.production_batches;
CREATE POLICY "Users can delete production_batches for their business"
  ON public.production_batches
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_batches.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_batches.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can view production_inputs for their business" ON public.production_inputs;
CREATE POLICY "Users can view production_inputs for their business"
  ON public.production_inputs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_inputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_inputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert production_inputs for their business" ON public.production_inputs;
CREATE POLICY "Users can insert production_inputs for their business"
  ON public.production_inputs
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_inputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_inputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete production_inputs for their business" ON public.production_inputs;
CREATE POLICY "Users can delete production_inputs for their business"
  ON public.production_inputs
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_inputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_inputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can view production_outputs for their business" ON public.production_outputs;
CREATE POLICY "Users can view production_outputs for their business"
  ON public.production_outputs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_outputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_outputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert production_outputs for their business" ON public.production_outputs;
CREATE POLICY "Users can insert production_outputs for their business"
  ON public.production_outputs
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_outputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_outputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete production_outputs for their business" ON public.production_outputs;
CREATE POLICY "Users can delete production_outputs for their business"
  ON public.production_outputs
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = production_outputs.business_id
        AND b.owner_id = auth.uid()
    )
    OR public.is_business_member(auth.uid(), production_outputs.business_id)
    OR public.is_system_admin(auth.uid())
  );

-- 5) Atomic RPC: record_production_batch
CREATE OR REPLACE FUNCTION public.record_production_batch(
  p_business_id uuid,
  p_title text,
  p_inputs jsonb,
  p_outputs jsonb,
  p_branch_id uuid DEFAULT NULL,
  p_batch_date date DEFAULT CURRENT_DATE,
  p_milling_cost numeric DEFAULT 0,
  p_labor_cost numeric DEFAULT 0,
  p_fuel_cost numeric DEFAULT 0,
  p_packaging_cost numeric DEFAULT 0,
  p_other_cost numeric DEFAULT 0,
  p_record_expense boolean DEFAULT false,
  p_expense_payment_method text DEFAULT 'cash',
  p_notes text DEFAULT NULL,
  p_batch_number text DEFAULT NULL,
  p_batch_id uuid DEFAULT NULL
)
RETURNS public.production_batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_is_authorized boolean := false;
  v_existing public.production_batches;
  v_batch_id uuid;
  v_batch_number text;
  v_milling numeric(14, 2) := GREATEST(COALESCE(p_milling_cost, 0), 0);
  v_labor numeric(14, 2) := GREATEST(COALESCE(p_labor_cost, 0), 0);
  v_fuel numeric(14, 2) := GREATEST(COALESCE(p_fuel_cost, 0), 0);
  v_packaging numeric(14, 2) := GREATEST(COALESCE(p_packaging_cost, 0), 0);
  v_other numeric(14, 2) := GREATEST(COALESCE(p_other_cost, 0), 0);
  v_processing_cost numeric(14, 2);
  v_raw_input_cost numeric(14, 2) := 0;
  v_total_batch_cost numeric(14, 2) := 0;
  v_total_input_qty numeric(14, 4) := 0;
  v_total_output_qty numeric(14, 4) := 0;
  v_yield_pct numeric(8, 2) := 0;
  v_expense_id uuid := NULL;
  v_item_id uuid;
  v_qty numeric(14, 4);
  v_unit_name text;
  v_unit_cost numeric(14, 4);
  v_line_cost numeric(14, 2);
  v_inv record;
  v_elem jsonb;
  v_output_count integer;
  v_idx integer := 0;
  v_allocated_sum numeric(14, 2) := 0;
  v_allocated_cost numeric(14, 2);
  v_out_unit_cost numeric(14, 4);
  v_new_qty numeric(14, 4);
  v_new_avg_cost numeric(14, 4);
  v_batch_row public.production_batches;
BEGIN
  -- Auth check
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = p_business_id AND b.owner_id = v_user_id
    )
    OR public.is_business_member(v_user_id, p_business_id)
    OR public.is_system_admin(v_user_id)
  ) INTO v_is_authorized;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Not authorized for this business';
  END IF;

  -- Idempotency check (for offline sync retries)
  IF p_batch_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.production_batches
    WHERE id = p_batch_id AND business_id = p_business_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Basic validations
  IF COALESCE(btrim(p_title), '') = '' THEN
    RAISE EXCEPTION 'Batch title is required';
  END IF;

  IF jsonb_typeof(p_inputs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_inputs) = 0 THEN
    RAISE EXCEPTION 'At least one raw input item is required';
  END IF;

  IF jsonb_typeof(p_outputs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_outputs) = 0 THEN
    RAISE EXCEPTION 'At least one finished output item is required';
  END IF;

  -- Lock all referenced inventory rows in deterministic ID order to avoid deadlocks
  PERFORM 1
  FROM public.inventory i
  WHERE i.business_id = p_business_id
    AND i.id IN (
      SELECT (e->>'inventory_item_id')::uuid FROM jsonb_array_elements(p_inputs) AS e
      UNION
      SELECT (e->>'inventory_item_id')::uuid FROM jsonb_array_elements(p_outputs) AS e
    )
  ORDER BY i.id
  FOR UPDATE;

  -- Generate batch number if omitted
  v_batch_id := COALESCE(p_batch_id, gen_random_uuid());
  IF COALESCE(btrim(p_batch_number), '') = '' THEN
    v_batch_number := 'BAT-' || to_char(COALESCE(p_batch_date, CURRENT_DATE), 'YYMMDD')
      || '-' || upper(substring(v_batch_id::text from 1 for 5));
  ELSE
    v_batch_number := btrim(p_batch_number);
  END IF;

  -- Pre-validate inputs & compute raw cost + total input qty
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_inputs)
  LOOP
    v_item_id := (v_elem->>'inventory_item_id')::uuid;
    v_qty := COALESCE((v_elem->>'quantity')::numeric, 0);

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Input quantity must be greater than zero';
    END IF;

    SELECT id, name, stock_quantity, cost_price, base_unit
      INTO v_inv
    FROM public.inventory
    WHERE id = v_item_id AND business_id = p_business_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Input inventory item not found';
    END IF;

    IF COALESCE(v_inv.stock_quantity, 0) < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, needed: %)',
        v_inv.name, COALESCE(v_inv.stock_quantity, 0), v_qty;
    END IF;

    v_unit_cost := COALESCE(NULLIF((v_elem->>'unit_cost')::numeric, 0), COALESCE(v_inv.cost_price, 0));
    IF v_unit_cost < 0 THEN
      v_unit_cost := 0;
    END IF;

    v_line_cost := ROUND(v_qty * v_unit_cost, 2);
    v_raw_input_cost := v_raw_input_cost + v_line_cost;
    v_total_input_qty := v_total_input_qty + v_qty;

    -- Deduct stock immediately (row is already locked)
    UPDATE public.inventory
    SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 0) - v_qty),
        updated_at = now()
    WHERE id = v_item_id;
  END LOOP;

  -- Pre-validate outputs & total output qty
  v_output_count := jsonb_array_length(p_outputs);
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_outputs)
  LOOP
    v_item_id := (v_elem->>'inventory_item_id')::uuid;
    v_qty := COALESCE((v_elem->>'quantity')::numeric, 0);

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Output quantity must be greater than zero';
    END IF;

    PERFORM 1 FROM public.inventory
    WHERE id = v_item_id AND business_id = p_business_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Output inventory item not found';
    END IF;

    v_total_output_qty := v_total_output_qty + v_qty;
  END LOOP;

  v_processing_cost := ROUND(v_milling + v_labor + v_fuel + v_packaging + v_other, 2);
  v_total_batch_cost := ROUND(v_raw_input_cost + v_processing_cost, 2);

  IF v_total_input_qty > 0 THEN
    v_yield_pct := ROUND((v_total_output_qty / v_total_input_qty) * 100, 2);
  ELSE
    v_yield_pct := 0;
  END IF;

  -- Optionally record processing cost as ONE expense row (no duplicates)
  IF p_record_expense AND v_processing_cost > 0 THEN
    INSERT INTO public.expenses (
      business_id,
      branch_id,
      user_id,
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
      'Processing batch ' || v_batch_number || ' — ' || btrim(p_title),
      v_processing_cost,
      COALESCE(NULLIF(btrim(p_expense_payment_method), ''), 'cash'),
      'Processing & Milling',
      COALESCE(p_batch_date, CURRENT_DATE),
      p_notes
    )
    RETURNING id INTO v_expense_id;
  END IF;

  -- Insert batch header
  INSERT INTO public.production_batches (
    id,
    business_id,
    branch_id,
    batch_number,
    batch_date,
    title,
    status,
    raw_input_cost,
    milling_cost,
    labor_cost,
    fuel_cost,
    packaging_cost,
    other_cost,
    processing_cost,
    total_batch_cost,
    total_input_qty,
    total_output_qty,
    yield_pct,
    expense_id,
    notes,
    created_by
  ) VALUES (
    v_batch_id,
    p_business_id,
    p_branch_id,
    v_batch_number,
    COALESCE(p_batch_date, CURRENT_DATE),
    btrim(p_title),
    'completed',
    v_raw_input_cost,
    v_milling,
    v_labor,
    v_fuel,
    v_packaging,
    v_other,
    v_processing_cost,
    v_total_batch_cost,
    v_total_input_qty,
    v_total_output_qty,
    v_yield_pct,
    v_expense_id,
    p_notes,
    v_user_id
  )
  RETURNING * INTO v_batch_row;

  -- Insert production_inputs rows
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_inputs)
  LOOP
    v_item_id := (v_elem->>'inventory_item_id')::uuid;
    v_qty := (v_elem->>'quantity')::numeric;

    SELECT cost_price, base_unit INTO v_inv
    FROM public.inventory
    WHERE id = v_item_id AND business_id = p_business_id;

    v_unit_name := COALESCE(NULLIF(btrim(v_elem->>'unit_name'), ''), COALESCE(v_inv.base_unit, 'kg'));
    v_unit_cost := COALESCE(NULLIF((v_elem->>'unit_cost')::numeric, 0), COALESCE(v_inv.cost_price, 0));
    v_line_cost := ROUND(v_qty * v_unit_cost, 2);

    INSERT INTO public.production_inputs (
      business_id,
      batch_id,
      inventory_item_id,
      quantity,
      unit_name,
      unit_cost,
      total_cost
    ) VALUES (
      p_business_id,
      v_batch_id,
      v_item_id,
      v_qty,
      v_unit_name,
      v_unit_cost,
      v_line_cost
    );
  END LOOP;

  -- Insert production_outputs rows & update inventory stock + weighted-average cost
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_outputs)
  LOOP
    v_idx := v_idx + 1;
    v_item_id := (v_elem->>'inventory_item_id')::uuid;
    v_qty := (v_elem->>'quantity')::numeric;

    SELECT stock_quantity, cost_price, base_unit INTO v_inv
    FROM public.inventory
    WHERE id = v_item_id AND business_id = p_business_id;

    v_unit_name := COALESCE(NULLIF(btrim(v_elem->>'unit_name'), ''), COALESCE(v_inv.base_unit, 'kg'));

    -- Allocate total_batch_cost proportionally by quantity; last item gets exact rounding remainder
    IF v_idx = v_output_count THEN
      v_allocated_cost := GREATEST(0, ROUND(v_total_batch_cost - v_allocated_sum, 2));
    ELSIF v_total_output_qty > 0 THEN
      v_allocated_cost := ROUND(v_total_batch_cost * (v_qty / v_total_output_qty), 2);
      v_allocated_sum := v_allocated_sum + v_allocated_cost;
    ELSE
      v_allocated_cost := 0;
    END IF;

    v_out_unit_cost := CASE WHEN v_qty > 0 THEN ROUND(v_allocated_cost / v_qty, 4) ELSE 0 END;

    INSERT INTO public.production_outputs (
      business_id,
      batch_id,
      inventory_item_id,
      quantity,
      unit_name,
      allocated_cost,
      unit_cost
    ) VALUES (
      p_business_id,
      v_batch_id,
      v_item_id,
      v_qty,
      v_unit_name,
      v_allocated_cost,
      v_out_unit_cost
    );

    -- Update finished good stock & weighted average cost_price
    v_new_qty := COALESCE(v_inv.stock_quantity, 0) + v_qty;
    IF v_new_qty > 0 THEN
      v_new_avg_cost := ROUND(
        ((GREATEST(COALESCE(v_inv.stock_quantity, 0), 0) * COALESCE(v_inv.cost_price, 0)) + v_allocated_cost)
        / v_new_qty,
        2
      );
    ELSE
      v_new_avg_cost := ROUND(v_out_unit_cost, 2);
    END IF;

    UPDATE public.inventory
    SET stock_quantity = v_new_qty,
        cost_price = v_new_avg_cost,
        updated_at = now()
    WHERE id = v_item_id;
  END LOOP;

  RETURN v_batch_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_production_batch(
  uuid, text, jsonb, jsonb, uuid, date, numeric, numeric, numeric, numeric, numeric, boolean, text, text, text, uuid
) TO authenticated;
