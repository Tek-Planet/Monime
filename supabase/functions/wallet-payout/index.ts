import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MONIME_PAYOUTS_URL = "https://api.monime.io/v1/payouts";
const FLUTTERWAVE_TRANSFERS_URL = "https://api.flutterwave.com/v3/transfers";

interface AllocationItem {
  produce_purchase_id: string;
  amount: number;
}

interface WalletPayoutRequest {
  business_id?: string;
  branch_id?: string | null;
  supplier_id?: string;
  amount?: number | string;
  currency?: string;
  provider?: string;
  transaction_type?: string;
  recipient_name?: string;
  recipient_channel?: string;
  recipient_account?: string;
  recipient_network_or_bank?: string;
  allocations?: AllocationItem[];
  description?: string;
  idempotency_key?: string;
}

interface JsonRecord {
  [key: string]: unknown;
}

function getEnv(names: string[]): string | null {
  for (const name of names) {
    const val = Deno.env.get(name)?.trim();
    if (val) return val;
  }
  return null;
}

function jsonResponse(body: JsonRecord, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

function normalizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d+]/g, "").trim();
}

function inferMonimeMomoProvider(network?: string): string {
  const n = String(network || "").toLowerCase();
  if (n.includes("afri")) return "m18"; // Afrimoney
  return "m17"; // Orange Money SL default
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    const user = userData.user;

    let body: WalletPayoutRequest = {};
    try {
      const raw = await req.text();
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      body = typeof parsed === "string" ? (JSON.parse(parsed) as WalletPayoutRequest) : (parsed as WalletPayoutRequest);
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const businessId = String(body.business_id || "").trim();
    const supplierId = String(body.supplier_id || "").trim();
    const branchId = body.branch_id && isUuid(String(body.branch_id)) ? String(body.branch_id) : null;
    const amountMajor = Number(body.amount);
    const provider = String(body.provider || "monime").toLowerCase() === "flutterwave" ? "flutterwave" : "monime";
    const txType = body.transaction_type === "advance_payout" ? "advance_payout" : "payout";
    const recipientChannel = body.recipient_channel === "bank_transfer" ? "bank_transfer" : "mobile_money";
    const recipientAccount = normalizePhoneDigits(String(body.recipient_account || ""));
    const recipientNetwork = String(body.recipient_network_or_bank || "").trim().slice(0, 100);
    const rawCurrency = String(body.currency || "SLE").toUpperCase().trim();
    const currency = rawCurrency === "SLL" ? "SLE" : rawCurrency || "SLE";
    const description = String(
      body.description || (txType === "advance_payout" ? "Farmer advance payout" : "Farmer/supplier payout"),
    )
      .trim()
      .slice(0, 200);
    const idempotencyKey = String(body.idempotency_key || `payout-${businessId}-${crypto.randomUUID()}`)
      .trim()
      .slice(0, 128);

    if (!isUuid(businessId)) {
      return jsonResponse({ error: "Valid business_id is required" }, 400);
    }
    if (!isUuid(supplierId)) {
      return jsonResponse({ error: "Valid supplier_id is required" }, 400);
    }
    if (!Number.isFinite(amountMajor) || amountMajor <= 0) {
      return jsonResponse({ error: "Payout amount must be greater than zero" }, 400);
    }
    if (!recipientAccount || recipientAccount.length < 6) {
      return jsonResponse({ error: "A valid recipient account or mobile money number is required" }, 400);
    }

    const sanitizedAllocations: AllocationItem[] = Array.isArray(body.allocations)
      ? body.allocations
          .filter(
            (a) =>
              a &&
              typeof a.produce_purchase_id === "string" &&
              isUuid(a.produce_purchase_id) &&
              Number.isFinite(Number(a.amount)) &&
              Number(a.amount) > 0,
          )
          .map((a) => ({
            produce_purchase_id: a.produce_purchase_id,
            amount: Math.round(Number(a.amount) * 100) / 100,
          }))
      : [];

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Authorize: owner, member with 'wallet' page access, or system admin
    const { data: biz } = await admin
      .from("businesses")
      .select("id, owner_id")
      .eq("id", businessId)
      .maybeSingle();

    if (!biz) {
      return jsonResponse({ error: "Business not found" }, 404);
    }

    let authorized = biz.owner_id === user.id;
    if (!authorized) {
      const { data: hasPage } = await admin.rpc("user_has_page_access", {
        _user_id: user.id,
        _business_id: businessId,
        _page: "wallet",
      });
      if (hasPage === true) {
        authorized = true;
      } else {
        const { data: isAdmin } = await admin.rpc("is_system_admin", {
          _user_id: user.id,
        });
        authorized = isAdmin === true;
      }
    }

    if (!authorized) {
      return jsonResponse({ error: "Forbidden: wallet payout permission required" }, 403);
    }

    // Verify supplier belongs to this business
    const { data: supplier } = await admin
      .from("suppliers")
      .select("id, name, business_id")
      .eq("id", supplierId)
      .eq("business_id", businessId)
      .maybeSingle();

    if (!supplier) {
      return jsonResponse({ error: "Supplier/farmer not found for this business" }, 404);
    }

    const recipientName = String(body.recipient_name || supplier.name || "Farmer").trim().slice(0, 120);

    // Atomically reserve funds (FOR UPDATE lock prevents race-condition overdrafts)
    const { data: txData, error: reserveErr } = await admin.rpc("wallet_reserve_payout", {
      p_business_id: businessId,
      p_supplier_id: supplierId,
      p_amount: Math.round(amountMajor * 100) / 100,
      p_fee_amount: 0,
      p_currency: currency,
      p_provider: provider,
      p_transaction_type: txType,
      p_recipient_name: recipientName,
      p_recipient_channel: recipientChannel,
      p_recipient_account: recipientAccount,
      p_recipient_network_or_bank: recipientNetwork || null,
      p_allocation_payload: sanitizedAllocations.length > 0 ? sanitizedAllocations : null,
      p_branch_id: branchId,
      p_description: description,
      p_idempotency_key: idempotencyKey,
      p_initiated_by: user.id,
      p_metadata: {
        source: "wallet_payout",
        supplier_name: supplier.name,
      },
    });

    if (reserveErr || !txData) {
      return jsonResponse({ error: reserveErr?.message || "Could not reserve payout funds" }, 400);
    }

    const tx = txData as JsonRecord;
    const txId = String(tx.id);

    // Idempotent retry: if already past pending, return current state without re-dispatching
    if (tx.status && tx.status !== "pending") {
      return jsonResponse({ success: true, transaction: tx, already_dispatched: true });
    }

    if (provider === "monime") {
      const spaceId = getEnv(["MONIME_SPACE_ID", "MONIME_TEST_SPACE_ID"]);
      const accessToken = getEnv(["MONIME_TOKEN", "MONIME_SECRET_TOKEN", "MONIME_TEST_SECRET_TOKEN"]);

      if (!spaceId || !accessToken) {
        const { data: failedTx } = await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: txId,
          p_reason: "Monime payout credentials are not configured on the server.",
          p_status: "failed",
        });
        return jsonResponse(
          {
            error: "Monime payouts are not configured yet. Reserved funds have been returned to your wallet.",
            transaction: (failedTx as JsonRecord) || tx,
          },
          503,
        );
      }

      const amountMinor = Math.round(amountMajor * 100);
      const destination =
        recipientChannel === "bank_transfer"
          ? {
              type: "bank",
              providerId: recipientNetwork || "bank",
              accountNumber: recipientAccount,
              accountName: recipientName,
            }
          : {
              type: "momo",
              providerId: inferMonimeMomoProvider(recipientNetwork),
              phoneNumber: recipientAccount,
            };

      const monimePayload = {
        amount: { currency, value: amountMinor },
        destination,
        metadata: {
          source: "wallet_payout",
          wallet_tx_id: txId,
          business_id: businessId,
          supplier_id: supplierId,
          transaction_type: txType,
        },
        reference: txId,
        description,
      };

      const monimeRes = await fetch(MONIME_PAYOUTS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          "Monime-Space-Id": spaceId,
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(monimePayload),
      });

      const monimeText = await monimeRes.text();
      let monimeData: JsonRecord = {};
      try {
        monimeData = JSON.parse(monimeText) as JsonRecord;
      } catch {
        monimeData = { raw: monimeText };
      }

      if (!monimeRes.ok || monimeData.success === false) {
        const messages = Array.isArray(monimeData.messages) ? monimeData.messages : [];
        const errMsg = String(
          messages[0] || monimeData.message || monimeData.error || `Monime payout failed (${monimeRes.status})`,
        );
        const { data: failedTx } = await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: txId,
          p_reason: errMsg,
          p_status: "failed",
        });
        return jsonResponse({ error: errMsg, transaction: (failedTx as JsonRecord) || tx }, 400);
      }

      const result = (monimeData.result || monimeData.data || monimeData) as JsonRecord;
      const providerRef = String(result.id || result.reference || txId);
      const remoteStatus = String(result.status || "").toLowerCase();

      if (["completed", "successful", "success", "paid"].includes(remoteStatus)) {
        const { data: confirmedTx } = await admin.rpc("wallet_confirm_payout", {
          p_wallet_tx_id: txId,
          p_provider_reference: providerRef,
          p_metadata: { provider_status: remoteStatus },
        });
        return jsonResponse({ success: true, transaction: (confirmedTx as JsonRecord) || tx });
      }

      const { data: updatedTx } = await admin
        .from("wallet_transactions")
        .update({
          provider_reference: providerRef,
          status: "processing",
        })
        .eq("id", txId)
        .select("*")
        .single();

      return jsonResponse({ success: true, transaction: (updatedTx as JsonRecord) || tx });
    }

    // Flutterwave transfer flow
    const flwSecret = getEnv(["FLUTTERWAVE_SECRET_KEY"]);
    if (!flwSecret) {
      const { data: failedTx } = await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: txId,
        p_reason: "Flutterwave transfer credentials are not configured on the server.",
        p_status: "failed",
      });
      return jsonResponse(
        {
          error: "Flutterwave payouts are not configured yet. Reserved funds have been returned to your wallet.",
          transaction: (failedTx as JsonRecord) || tx,
        },
        503,
      );
    }

    const flwPayload = {
      account_bank: recipientChannel === "bank_transfer" ? recipientNetwork || "MPS" : "MPS",
      account_number: recipientAccount,
      amount: Math.round(amountMajor * 100) / 100,
      currency: currency === "SLE" ? "SLL" : currency,
      narration: description,
      reference: txId,
      beneficiary_name: recipientName,
      meta: {
        source: "wallet_payout",
        wallet_tx_id: txId,
        business_id: businessId,
        supplier_id: supplierId,
        transaction_type: txType,
      },
    };

    const flwRes = await fetch(FLUTTERWAVE_TRANSFERS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${flwSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(flwPayload),
    });

    const flwData = (await flwRes.json().catch(() => ({}))) as JsonRecord;
    const flwInner = (flwData.data || {}) as JsonRecord;

    if (!flwRes.ok || flwData.status !== "success") {
      const errMsg = String(flwData.message || `Flutterwave transfer failed (${flwRes.status})`);
      const { data: failedTx } = await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: txId,
        p_reason: errMsg,
        p_status: "failed",
      });
      return jsonResponse({ error: errMsg, transaction: (failedTx as JsonRecord) || tx }, 400);
    }

    const providerRef = String(flwInner.id || flwInner.reference || txId);
    const remoteStatus = String(flwInner.status || "").toLowerCase();

    if (["successful", "completed", "success"].includes(remoteStatus)) {
      const { data: confirmedTx } = await admin.rpc("wallet_confirm_payout", {
        p_wallet_tx_id: txId,
        p_provider_reference: providerRef,
        p_metadata: { provider_status: remoteStatus },
      });
      return jsonResponse({ success: true, transaction: (confirmedTx as JsonRecord) || tx });
    }

    const { data: updatedTx } = await admin
      .from("wallet_transactions")
      .update({
        provider_reference: providerRef,
        status: "processing",
      })
      .eq("id", txId)
      .select("*")
      .single();

    return jsonResponse({ success: true, transaction: (updatedTx as JsonRecord) || tx });
  } catch (error: unknown) {
    console.error("wallet-payout error:", error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Wallet payout failed" },
      500,
    );
  }
});
