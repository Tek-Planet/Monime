-- ============================================================================
-- MiBuks AI Business Assistant — Phase 1, Step 2 Migration
-- Deterministic, Read-Only SQL Summary RPCs (Starter 4-Tool Slice)
--
-- Why SQL functions instead of LLM math?
--   1. Numbers are calculated deterministically by Postgres and match the UI.
--   2. Every function uses SECURITY INVOKER (so Postgres RLS stays active)
--      PLUS explicit membership & page-permission checks (defense in depth).
--   3. You can test every function directly in the Supabase SQL Editor before
--      connecting OpenAI.
-- ============================================================================

-- 0) Ensure required helper functions exist (no-op if already present)
DO $$
BEGIN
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

-- Shared internal helper: check caller is authenticated, belongs to business,
-- and holds at least one of the required page permissions.
CREATE OR REPLACE FUNCTION public._ai_assert_access(
  p_business_id uuid,
  p_pages text[]
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_currency text;
  v_is_owner boolean := false;
  v_is_admin boolean := false;
  v_has_page boolean := false;
  v_page text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(NULLIF(btrim(b.currency), ''), 'SLL'), (b.owner_id = v_uid)
    INTO v_currency, v_is_owner
  FROM public.businesses b
  WHERE b.id = p_business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access denied: business not found or not accessible';
  END IF;

  v_is_admin := public.is_system_admin(v_uid);
  IF v_is_owner OR v_is_admin THEN
    RETURN v_currency;
  END IF;

  IF NOT public.is_business_member(v_uid, p_business_id) THEN
    RAISE EXCEPTION 'Access denied: not a member of this business';
  END IF;

  FOREACH v_page IN ARRAY p_pages LOOP
    IF public.user_has_page_access(v_uid, p_business_id, v_page) THEN
      v_has_page := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_page THEN
    RAISE EXCEPTION 'Access denied: missing required page permission';
  END IF;

  RETURN v_currency;
END;
$$;

-- 1) ai_get_sales_summary
CREATE OR REPLACE FUNCTION public.ai_get_sales_summary(
  p_business_id uuid,
  p_from date DEFAULT (CURRENT_DATE - 29),
  p_to date DEFAULT CURRENT_DATE,
  p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_from date := LEAST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_to date := GREATEST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_total numeric(14, 2) := 0;
  v_orders integer := 0;
  v_avg numeric(14, 2) := 0;
  v_by_method jsonb := '[]'::jsonb;
  v_daily jsonb := '[]'::jsonb;
BEGIN
  v_currency := public._ai_assert_access(p_business_id, ARRAY['sales', 'reports']);

  SELECT
    COALESCE(SUM(s.total_amount), 0)::numeric(14, 2),
    COUNT(*)::integer
  INTO v_total, v_orders
  FROM public.sales s
  WHERE s.business_id = p_business_id
    AND s.sale_date::date BETWEEN v_from AND v_to
    AND (p_branch_id IS NULL OR s.branch_id = p_branch_id);

  IF v_orders > 0 THEN
    v_avg := ROUND(v_total / v_orders, 2);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'payment_method', method_name,
        'orders', method_orders,
        'total', method_total
      )
      ORDER BY method_total DESC
    ),
    '[]'::jsonb
  )
  INTO v_by_method
  FROM (
    SELECT
      COALESCE(NULLIF(btrim(s.payment_method), ''), 'unspecified') AS method_name,
      COUNT(*)::integer AS method_orders,
      COALESCE(SUM(s.total_amount), 0)::numeric(14, 2) AS method_total
    FROM public.sales s
    WHERE s.business_id = p_business_id
      AND s.sale_date::date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
    GROUP BY 1
  ) t;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('date', day_date, 'orders', day_orders, 'total', day_total)
      ORDER BY day_date DESC
    ),
    '[]'::jsonb
  )
  INTO v_daily
  FROM (
    SELECT
      s.sale_date::date AS day_date,
      COUNT(*)::integer AS day_orders,
      COALESCE(SUM(s.total_amount), 0)::numeric(14, 2) AS day_total
    FROM public.sales s
    WHERE s.business_id = p_business_id
      AND s.sale_date::date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
    GROUP BY 1
    ORDER BY day_date DESC
    LIMIT 31
  ) d;

  RETURN jsonb_build_object(
    'currency', v_currency,
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'branch_id', p_branch_id,
    'has_data', (v_orders > 0),
    'total_sales', v_total,
    'order_count', v_orders,
    'avg_order_value', v_avg,
    'by_payment_method', v_by_method,
    'recent_daily', v_daily
  );
END;
$$;

-- 2) ai_get_expense_summary
CREATE OR REPLACE FUNCTION public.ai_get_expense_summary(
  p_business_id uuid,
  p_from date DEFAULT (CURRENT_DATE - 29),
  p_to date DEFAULT CURRENT_DATE,
  p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_from date := LEAST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_to date := GREATEST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_total numeric(14, 2) := 0;
  v_count integer := 0;
  v_by_category jsonb := '[]'::jsonb;
  v_top jsonb := '[]'::jsonb;
BEGIN
  v_currency := public._ai_assert_access(p_business_id, ARRAY['expenses', 'reports']);

  SELECT
    COALESCE(SUM(e.amount), 0)::numeric(14, 2),
    COUNT(*)::integer
  INTO v_total, v_count
  FROM public.expenses e
  WHERE e.business_id = p_business_id
    AND e.expense_date::date BETWEEN v_from AND v_to
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('category', cat_name, 'count', cat_count, 'total', cat_total)
      ORDER BY cat_total DESC
    ),
    '[]'::jsonb
  )
  INTO v_by_category
  FROM (
    SELECT
      COALESCE(NULLIF(btrim(e.category), ''), 'Uncategorized') AS cat_name,
      COUNT(*)::integer AS cat_count,
      COALESCE(SUM(e.amount), 0)::numeric(14, 2) AS cat_total
    FROM public.expenses e
    WHERE e.business_id = p_business_id
      AND e.expense_date::date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY 1
  ) c;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', expense_date,
        'description', description,
        'category', category,
        'amount', amount
      )
      ORDER BY amount DESC
    ),
    '[]'::jsonb
  )
  INTO v_top
  FROM (
    SELECT
      e.expense_date::date AS expense_date,
      e.description,
      COALESCE(NULLIF(btrim(e.category), ''), 'Uncategorized') AS category,
      e.amount::numeric(14, 2) AS amount
    FROM public.expenses e
    WHERE e.business_id = p_business_id
      AND e.expense_date::date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    ORDER BY e.amount DESC
    LIMIT 5
  ) te;

  RETURN jsonb_build_object(
    'currency', v_currency,
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'branch_id', p_branch_id,
    'has_data', (v_count > 0),
    'total_expenses', v_total,
    'expense_count', v_count,
    'by_category', v_by_category,
    'top_expenses', v_top
  );
END;
$$;

-- 3) ai_get_profit_and_loss
--    Compares current period vs. equal-length prior period.
--    Avoids double-counting agribusiness rows that already linked an expense_id.
CREATE OR REPLACE FUNCTION public.ai_get_profit_and_loss(
  p_business_id uuid,
  p_from date DEFAULT (CURRENT_DATE - 29),
  p_to date DEFAULT CURRENT_DATE,
  p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_from date := LEAST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_to date := GREATEST(COALESCE(p_from, CURRENT_DATE - 29), COALESCE(p_to, CURRENT_DATE));
  v_days integer;
  v_prev_from date;
  v_prev_to date;
  v_revenue numeric(14, 2) := 0;
  v_expenses numeric(14, 2) := 0;
  v_net_profit numeric(14, 2) := 0;
  v_prev_revenue numeric(14, 2) := 0;
  v_prev_expenses numeric(14, 2) := 0;
  v_prev_profit numeric(14, 2) := 0;
  v_unlinked_produce numeric(14, 2) := 0;
  v_unlinked_processing numeric(14, 2) := 0;
  v_margin_pct numeric(8, 2) := 0;
BEGIN
  v_currency := public._ai_assert_access(p_business_id, ARRAY['reports']);

  v_days := (v_to - v_from) + 1;
  v_prev_to := v_from - 1;
  v_prev_from := v_prev_to - (v_days - 1);

  SELECT COALESCE(SUM(s.total_amount), 0)::numeric(14, 2)
    INTO v_revenue
  FROM public.sales s
  WHERE s.business_id = p_business_id
    AND s.sale_date::date BETWEEN v_from AND v_to
    AND (p_branch_id IS NULL OR s.branch_id = p_branch_id);

  SELECT COALESCE(SUM(e.amount), 0)::numeric(14, 2)
    INTO v_expenses
  FROM public.expenses e
  WHERE e.business_id = p_business_id
    AND e.expense_date::date BETWEEN v_from AND v_to
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_net_profit := ROUND(v_revenue - v_expenses, 2);
  IF v_revenue > 0 THEN
    v_margin_pct := ROUND((v_net_profit / v_revenue) * 100, 2);
  END IF;

  -- Equal-length previous period for verified comparison
  SELECT COALESCE(SUM(s.total_amount), 0)::numeric(14, 2)
    INTO v_prev_revenue
  FROM public.sales s
  WHERE s.business_id = p_business_id
    AND s.sale_date::date BETWEEN v_prev_from AND v_prev_to
    AND (p_branch_id IS NULL OR s.branch_id = p_branch_id);

  SELECT COALESCE(SUM(e.amount), 0)::numeric(14, 2)
    INTO v_prev_expenses
  FROM public.expenses e
  WHERE e.business_id = p_business_id
    AND e.expense_date::date BETWEEN v_prev_from AND v_prev_to
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_prev_profit := ROUND(v_prev_revenue - v_prev_expenses, 2);

  -- Informational only: agribusiness costs not linked to expenses (never double-counted)
  IF to_regclass('public.produce_purchases') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(SUM(net_payable), 0)::numeric(14, 2)
      FROM public.produce_purchases
      WHERE business_id = $1
        AND purchase_date::date BETWEEN $2 AND $3
        AND expense_id IS NULL
        AND ($4 IS NULL OR branch_id = $4)
    $q$
    INTO v_unlinked_produce
    USING p_business_id, v_from, v_to, p_branch_id;
  END IF;

  IF to_regclass('public.production_batches') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(SUM(processing_cost), 0)::numeric(14, 2)
      FROM public.production_batches
      WHERE business_id = $1
        AND batch_date::date BETWEEN $2 AND $3
        AND expense_id IS NULL
        AND status = 'completed'
        AND ($4 IS NULL OR branch_id = $4)
    $q$
    INTO v_unlinked_processing
    USING p_business_id, v_from, v_to, p_branch_id;
  END IF;

  RETURN jsonb_build_object(
    'currency', v_currency,
    'period', jsonb_build_object('from', v_from, 'to', v_to, 'days', v_days),
    'previous_period', jsonb_build_object('from', v_prev_from, 'to', v_prev_to),
    'branch_id', p_branch_id,
    'has_data', (v_revenue > 0 OR v_expenses > 0 OR v_unlinked_produce > 0 OR v_unlinked_processing > 0),
    'revenue', v_revenue,
    'recorded_expenses', v_expenses,
    'net_profit', v_net_profit,
    'profit_margin_pct', v_margin_pct,
    'comparison', jsonb_build_object(
      'previous_revenue', v_prev_revenue,
      'revenue_change', ROUND(v_revenue - v_prev_revenue, 2),
      'previous_expenses', v_prev_expenses,
      'expense_change', ROUND(v_expenses - v_prev_expenses, 2),
      'previous_net_profit', v_prev_profit,
      'profit_change', ROUND(v_net_profit - v_prev_profit, 2)
    ),
    'agribusiness_notes', jsonb_build_object(
      'unlinked_produce_purchases', v_unlinked_produce,
      'unlinked_processing_costs', v_unlinked_processing,
      'note', 'These costs are NOT already in recorded_expenses (expense_id is NULL) and are shown separately to avoid double-counting.'
    )
  );
END;
$$;

-- 4) ai_get_low_stock_items
CREATE OR REPLACE FUNCTION public.ai_get_low_stock_items(
  p_business_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 20), 50));
  v_low_count integer := 0;
  v_out_count integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_currency := public._ai_assert_access(p_business_id, ARRAY['inventory', 'reports']);

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE COALESCE(i.stock_quantity, 0) <= 0)::integer
  INTO v_low_count, v_out_count
  FROM public.inventory i
  WHERE i.business_id = p_business_id
    AND COALESCE(i.is_active, true) = true
    AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
    AND (
      COALESCE(i.stock_quantity, 0) <= 0
      OR (i.min_stock_level IS NOT NULL AND i.min_stock_level > 0 AND i.stock_quantity <= i.min_stock_level)
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'name', name,
        'item_type', item_type,
        'base_unit', base_unit,
        'stock_quantity', stock_quantity,
        'min_stock_level', min_stock_level,
        'cost_price', cost_price,
        'unit_price', unit_price,
        'status', status
      )
      ORDER BY stock_quantity ASC, name ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      i.name,
      COALESCE(i.item_type, 'retail_product') AS item_type,
      COALESCE(i.base_unit, 'unit') AS base_unit,
      COALESCE(i.stock_quantity, 0) AS stock_quantity,
      i.min_stock_level,
      i.cost_price,
      i.unit_price,
      CASE
        WHEN COALESCE(i.stock_quantity, 0) <= 0 THEN 'out_of_stock'
        ELSE 'low_stock'
      END AS status
    FROM public.inventory i
    WHERE i.business_id = p_business_id
      AND COALESCE(i.is_active, true) = true
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (
        COALESCE(i.stock_quantity, 0) <= 0
        OR (i.min_stock_level IS NOT NULL AND i.min_stock_level > 0 AND i.stock_quantity <= i.min_stock_level)
      )
    ORDER BY COALESCE(i.stock_quantity, 0) ASC, i.name ASC
    LIMIT v_limit
  ) ls;

  RETURN jsonb_build_object(
    'currency', v_currency,
    'branch_id', p_branch_id,
    'has_data', (v_low_count > 0),
    'total_low_stock_count', v_low_count,
    'out_of_stock_count', v_out_count,
    'items', v_items
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public._ai_assert_access(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_get_sales_summary(uuid, date, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_get_expense_summary(uuid, date, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_get_profit_and_loss(uuid, date, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_get_low_stock_items(uuid, uuid, integer) TO authenticated;
