-- ============================================================================
-- MiBuks AI Business Assistant — Phase 1, Step 1 Migration
-- Supporting tables for conversations, messages, agent runs, tool calls & usage
-- Additive, non-breaking schema extensions (Option A: Supabase Edge Function)
-- Note: These tables stay 100% reusable if migrating later to FastAPI/LangGraph.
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

-- 1) ai_conversations: session metadata & ownership
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid NULL REFERENCES public.branches(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation',
  context_route text NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_business
  ON public.ai_conversations (user_id, business_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_business
  ON public.ai_conversations (business_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 2) ai_messages: ordered chat turns (denormalized business_id & user_id for fast RLS)
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_created
  ON public.ai_messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ai_messages_business
  ON public.ai_messages (business_id, created_at DESC);

-- 3) ai_agent_runs: execution metadata per assistant turn (server-written audit trail)
CREATE TABLE IF NOT EXISTS public.ai_agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed', 'denied')),
  provider text NULL,
  model text NULL,
  prompt_summary text NULL,
  tool_call_count integer NOT NULL DEFAULT 0 CHECK (tool_call_count >= 0),
  duration_ms integer NULL CHECK (duration_ms IS NULL OR duration_ms >= 0),
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_conversation
  ON public.ai_agent_runs (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_business_created
  ON public.ai_agent_runs (business_id, created_at DESC);

-- 4) ai_tool_calls: every tool invocation with validated args & result summary
CREATE TABLE IF NOT EXISTS public.ai_tool_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.ai_agent_runs(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tool_name text NOT NULL,
  arguments jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'succeeded' CHECK (status IN ('succeeded', 'failed', 'denied')),
  result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  duration_ms integer NULL CHECK (duration_ms IS NULL OR duration_ms >= 0),
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_run
  ON public.ai_tool_calls (run_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_business_tool
  ON public.ai_tool_calls (business_id, tool_name, created_at DESC);

-- 5) ai_usage_logs: token counts, latency & cost tracking per run
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NULL REFERENCES public.ai_agent_runs(id) ON DELETE SET NULL,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  estimated_cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  latency_ms integer NULL CHECK (latency_ms IS NULL OR latency_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_business_created
  ON public.ai_usage_logs (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_created
  ON public.ai_usage_logs (user_id, created_at DESC);

-- ============================================================================
-- 6) Row-Level Security (RLS)
--    Design rule:
--      - Users ONLY see their own conversations & messages within a business
--        they actively belong to (prevents leaking privileged answers across
--        staff with different RBAC page permissions).
--      - Business owners & system admins can audit runs/tool calls/usage.
--      - Client apps CANNOT directly insert/update/delete telemetry tables
--        (ai_agent_runs, ai_tool_calls, ai_usage_logs) — server-only writes!
-- ============================================================================

ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_tool_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

-- ai_conversations policies
DROP POLICY IF EXISTS "Users can view their own ai_conversations" ON public.ai_conversations;
CREATE POLICY "Users can view their own ai_conversations"
  ON public.ai_conversations
  FOR SELECT
  USING (
    (
      user_id = auth.uid()
      AND (
        EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id = ai_conversations.business_id AND b.owner_id = auth.uid()
        )
        OR public.is_business_member(auth.uid(), ai_conversations.business_id)
      )
    )
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can create their own ai_conversations" ON public.ai_conversations;
CREATE POLICY "Users can create their own ai_conversations"
  ON public.ai_conversations
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = ai_conversations.business_id AND b.owner_id = auth.uid()
      )
      OR public.is_business_member(auth.uid(), ai_conversations.business_id)
      OR public.is_system_admin(auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update their own ai_conversations" ON public.ai_conversations;
CREATE POLICY "Users can update their own ai_conversations"
  ON public.ai_conversations
  FOR UPDATE
  USING (user_id = auth.uid() OR public.is_system_admin(auth.uid()))
  WITH CHECK (user_id = auth.uid() OR public.is_system_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can delete their own ai_conversations" ON public.ai_conversations;
CREATE POLICY "Users can delete their own ai_conversations"
  ON public.ai_conversations
  FOR DELETE
  USING (user_id = auth.uid() OR public.is_system_admin(auth.uid()));

-- ai_messages policies
DROP POLICY IF EXISTS "Users can view messages in their own ai_conversations" ON public.ai_messages;
CREATE POLICY "Users can view messages in their own ai_conversations"
  ON public.ai_messages
  FOR SELECT
  USING (
    (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.ai_conversations c
        WHERE c.id = ai_messages.conversation_id
          AND c.user_id = auth.uid()
          AND c.business_id = ai_messages.business_id
      )
    )
    OR public.is_system_admin(auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert user messages in their own ai_conversations" ON public.ai_messages;
CREATE POLICY "Users can insert user messages in their own ai_conversations"
  ON public.ai_messages
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND role = 'user'
    AND EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = ai_messages.conversation_id
        AND c.user_id = auth.uid()
        AND c.business_id = ai_messages.business_id
    )
  );

-- ai_agent_runs policies (SELECT-only for clients; Edge Function writes via service role)
DROP POLICY IF EXISTS "Users and owners can view ai_agent_runs" ON public.ai_agent_runs;
CREATE POLICY "Users and owners can view ai_agent_runs"
  ON public.ai_agent_runs
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = ai_agent_runs.business_id AND b.owner_id = auth.uid()
    )
    OR public.is_system_admin(auth.uid())
  );

-- ai_tool_calls policies (SELECT-only for clients; Edge Function writes via service role)
DROP POLICY IF EXISTS "Users and owners can view ai_tool_calls" ON public.ai_tool_calls;
CREATE POLICY "Users and owners can view ai_tool_calls"
  ON public.ai_tool_calls
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = ai_tool_calls.business_id AND b.owner_id = auth.uid()
    )
    OR public.is_system_admin(auth.uid())
  );

-- ai_usage_logs policies (SELECT-only for clients; Edge Function writes via service role)
DROP POLICY IF EXISTS "Users and owners can view ai_usage_logs" ON public.ai_usage_logs;
CREATE POLICY "Users and owners can view ai_usage_logs"
  ON public.ai_usage_logs
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = ai_usage_logs.business_id AND b.owner_id = auth.uid()
    )
    OR public.is_system_admin(auth.uid())
  );
