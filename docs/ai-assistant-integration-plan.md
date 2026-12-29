# MiBuks AI Business Assistant Integration Plan

**Status:** Planning Approved — Starting **Option A (Supabase Edge Function)**  
**Created:** 2026-12-29  
**Source Proposal:** `public/assets/aistudio/Proposed_AI_Integration_Plan_ed08d248.pdf`  
**Target Dev Supabase Project:** `Mibuk-Dev` (`hpfyaxdhjzibxfjolhvw`)

> **Learning-First Approach:** We are implementing this plan incrementally so every layer (Auth/JWT, Postgres RLS, deterministic SQL tools, LLM tool-calling loop, approval gates, and UI) is clear, testable, and reusable.

---

## 1. Strategic Architecture: Two-Stage Path

### Stage 1 (Current Choice): Option A — Supabase Edge Function (`ai-assistant`)
- Runs inside this existing repo using TypeScript/Deno (`supabase/functions/ai-assistant`).
- Enforces `verify_jwt = true` and uses a **user-scoped Supabase client** (`Authorization` header passed through) so Postgres Row-Level Security (RLS) automatically enforces tenant isolation.
- Zero extra server to host or maintain while proving Phases 1–2 (Read-Only BI Agent + Human-Approved Write Actions).

### Stage 2 (Future Upgrade): Option B — Separate Python FastAPI + LangChain/LangGraph Service
- Introduce once we reach **Phase 3–4** (multi-step durable workflows, pause/resume checkpoints, retries, long-running jobs, or complex Monday.com-style automations).
- **Zero wasted work:** The Postgres tables (`ai_*`), deterministic SQL RPCs (`ai_get_*`), approval gates, and frontend API contract stay **100% reusable** when swapping the orchestrator from Edge Function to FastAPI/LangGraph.

---

## 2. Current-State Audit of MiBuks (Codebase Baseline)

| Area | Existing Assets | Gap / Action Required |
| --- | --- | --- |
| **Chatbot UI & Backend** | `src/components/ChatBotWidget.tsx` + `supabase/functions/chat-support/index.ts` (FAQ keyword match + streaming Lovable AI gateway via `LOVABLE_API_KEY`) | Currently sends the public anon key (`SUPABASE_PUBLISHABLE_KEY`), has `verify_jwt = false`, and has no access to business data. Keep FAQ mode for guests; add authenticated agent mode for signed-in users. |
| **Read Tool Data Tables** | `sales`, `sale_items`, `expenses`, `invoices`, `invoice_items`, `customers`, `credit_transactions`, `suppliers`, `inventory`, `produce_purchases`, `farmer_advances`, `production_batches`, `loan_applications`, `loan_disbursements`, `loan_repayments`, `fund_disbursements`, `fund_repayments` | Add deterministic SQL summary RPCs (`ai_get_*`) so numbers match the Reports page (never LLM arithmetic). |
| **RBAC & Tenant Helpers** | `is_business_member`, `user_has_page_access`, `user_has_branch_access`, `is_ngo_admin`, `is_system_admin` | Reuse inside every AI tool RPC; never trust model-supplied `user_id`, `business_id`, `branch_id`, or `role`. |
| **Email Infrastructure** | `supabase/functions/send-shared-document/index.ts` uses `resend@4.0.0` (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`) | Reuse for Phase 2 approved invoice emails. |
| **Audit Trail** | `public.activity_logs` | Keep financial/business writes in `activity_logs`; store AI conversation/run/tool/cost logs in separate `ai_*` tables. |
| **Atomic Write RPCs** | Agribusiness already has `record_produce_purchase`, `record_farmer_advance`, `settle_produce_purchases`, `record_production_batch` | Before Phase 2 writes, add atomic server-validated RPCs for `record_expense`, `record_sale`, and `create_invoice` (with idempotency keys). |

### Important Caveats Discovered
1. **Double-counting protection in P&L:** `produce_purchases` and `production_batches` can optionally link to an `expense_id`. `ai_get_profit_and_loss` must avoid counting linked records twice.
2. **Legacy `project_id` in `supabase/config.toml`:** Line 1 still points to `lgstierfmiezdeqhwyap`; always pass `--project-ref hpfyaxdhjzibxfjolhvw` when deploying Edge Functions to `Mibuk-Dev`.
3. **Strict client-side separation:** Never import/expose service-role keys in the browser. Only telemetry inserts (runs/tool calls/usage) use server-side elevated writes after the user JWT has been verified.

---

## 3. Request Lifecycle & Security Model

```text
React Frontend (ChatBotWidget / future /assistant page)
   │  Authorization: Bearer <user Supabase session JWT>
   ▼
Supabase Edge Function: ai-assistant (verify_jwt = true)
   │  1. Verify JWT -> resolve auth.uid()
   │  2. Resolve business membership, role & branch scope from DB
   │  3. Load recent conversation history from ai_messages
   │  4. Call LLM with strict tool catalogue schemas
   │  5. Validate LLM tool args (Zod) & check RBAC page permission
   │  6. Execute scoped SQL RPC using user-scoped Supabase client (RLS active!)
   │  7. Loop (max 4 tool steps) -> return grounded answer + sources/period
   │  8. Write run/tool/usage logs to ai_agent_runs, ai_tool_calls, ai_usage_logs
   ▼
Structured JSON Response { conversation_id, run_id, answer, sources, tool_calls }
```

### Risk Levels (from Proposal Section 9)
- **Level 1 — Read:** Summaries, stock levels, balances, invoices → execute within verified user/business scope.
- **Level 2 — Prepare:** Draft invoices, restocking proposals, emails → no DB commit; show preview & source data.
- **Level 3 — Controlled Write:** Record expense/sale, issue invoice, send email → requires explicit human **Approve** click, permission recheck, idempotency key, and atomic RPC.
- **Level 4 — Restricted:** Loan approval, fund disbursement, deleting accounts, changing permissions → human-only via existing admin flows.

---

## 4. Initial Tool Catalogue (Phase 1 — Read-Only)

| Tool Name | Source Tables | Required Page Access | Purpose |
| --- | --- | --- | --- |
| `get_business_summary` | `sales`, `expenses`, `invoices`, `inventory` | `dashboard` or `reports` | High-level KPIs for a period |
| `get_sales_summary` | `sales`, `sale_items` | `sales` or `reports` | Revenue, order count, payment-method split |
| `get_expense_summary` | `expenses` | `expenses` or `reports` | Expense totals by category |
| `get_profit_and_loss` | `sales`, `expenses` (+ non-duplicated agri costs) | `reports` | Server-calculated P&L with period comparison |
| `get_inventory_summary` | `inventory` | `inventory` or `reports` | Stock counts, cost & retail valuation by `item_type` |
| `get_low_stock_items` | `inventory` | `inventory` | Items at or below `min_stock_level` |
| `get_outstanding_invoices` | `invoices` | `invoices` or `reports` | Unpaid/overdue invoices and aging |
| `get_customer_details` | `customers`, `credit_transactions` | `customers` | Permitted customer search & balances |
| `get_supplier_balances` | `suppliers`, `produce_purchases`, `farmer_advances` | `suppliers` or `produce_purchases` | Payables, open advances, net position |
| `get_loan_repayment_summary` | `loan_*`, `fund_*` | `credit` or `is_ngo_admin` | Permitted loan/repayment snapshot |

---

## 5. Phased Implementation Roadmap

### Phase 1 — Read-Only BI Agent (Option A: Edge Function)
- [x] **Step 1:** Database schema & RLS for `ai_conversations`, `ai_messages`, `ai_agent_runs`, `ai_tool_calls`, `ai_usage_logs` (`supabase/migrations/20261229000000_ai_assistant_phase1.sql`).
- [x] **Step 2:** Deterministic read-only SQL RPCs (`ai_get_sales_summary`, `ai_get_expense_summary`, `ai_get_profit_and_loss`, `ai_get_low_stock_items`) with `SECURITY INVOKER` + `auth.uid()` + RBAC + `branch_id` checks (`supabase/migrations/20261229010000_ai_assistant_tools_phase1.sql`).
- [x] **Step 3:** Authenticated `supabase/functions/ai-assistant/index.ts` (`verify_jwt = true`) using OpenAI Chat Completions tool-calling (`OPENAI_API_KEY`, default `gpt-4o-mini`), strict arg validation, bounded tool loop (max 4 calls), structured responses, and run/cost logging.
- [x] **Step 4:** Frontend integration in `ChatBotWidget.tsx` (keep FAQ mode for guests; add **Ask My Business** mode for signed-in users sending real `session.access_token`) + optional route context hint and source badges.
- [ ] **Step 5:** Acceptance & negative security tests (cross-tenant denial, staff RBAC denial, math accuracy vs. Reports, missing-data honesty, error handling).

### Phase 2 — Controlled Write Actions & Approval Cards
- Add `ai_action_approvals` table.
- Add atomic server-validated RPCs: `ai_record_expense`, `ai_record_sale`, `ai_create_invoice` (with idempotency keys).
- Add draft/prepare tools (`prepare_invoice`, `prepare_expense`, `prepare_sale`) + approval UI cards in chat.
- Wire `send_invoice_email` through existing Resend email service after explicit approval.

### Phase 3 — Multi-Step Workflows (Option B Evaluation Point)
- Evaluate migrating orchestration to a **FastAPI + LangChain + LangGraph** service for stateful checkpoints, retries, and human-in-the-loop pauses.
- Reuse all existing Postgres tables, `ai_*` audit tables, and SQL RPCs unchanged.

### Phase 4 — Monday.com-Style Automation Engine
- Add `ai_automations` and `ai_automation_runs`.
- Use **Supabase Cron (`pg_cron` + `pg_net`)** for deterministic triggers (overdue invoices, low stock, daily/weekly briefings, repayment reminders, expense anomalies); invoke the LLM only when summarizing or drafting text.

### Phase 5 — Proactive Intelligence
- Add `ai_insights` and `ai_preferences` for anomaly detection, briefings, and explainable recommendations.

### Phase 6 — NGO & Specialist Capabilities
- Add `is_ngo_admin`-scoped portfolio review, fund utilization, repayment health, and funding readiness tools (human-only lending/approval decisions).

---

## 6. Phase 1 Acceptance & Negative Security Checklist

- [ ] Unauthenticated request to `ai-assistant` returns `401`.
- [ ] User in Business A asking about Business B (even naming a Business B ID) receives zero Business B data.
- [ ] Staff member without `'reports'` / `'expenses'` access is denied by the tool RPC itself (not just by the prompt).
- [ ] P&L, sales, expenses, invoices, and low-stock totals match the existing UI pages for the exact same date range.
- [ ] Asking about a period with no records explicitly states no records were found (no fabricated numbers).
- [ ] Every answer grounded in tools shows the date range / tool source used.
- [ ] Tool failures surface honestly without claiming success.
- [ ] `ai_agent_runs`, `ai_tool_calls`, and `ai_usage_logs` capture execution metadata without exposing raw secrets or unnecessary PII.

---

## 7. Confirmed Decisions (Phase 1)

1. **LLM Provider:** **OpenAI API** (`OPENAI_API_KEY` secret in Supabase; model defaults to `gpt-4o-mini`, overridable via `OPENAI_MODEL`).
2. **First Tool Slice:** Starter **4 read-only tools** (`get_sales_summary`, `get_expense_summary`, `get_profit_and_loss`, `get_low_stock_items`); remaining 6 tools follow once Phase 1 is verified live.
3. **UI Surface:** Toggle inside the existing floating `ChatBotWidget` (**Help FAQ** vs **Ask My Business** for signed-in users); guest FAQ stays untouched.
