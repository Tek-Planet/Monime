import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MONIME_CHECKOUT_URL = "https://api.monime.io/v1/checkout-sessions";
const FLUTTERWAVE_TX_URL = "https://api.flutterwave.com/v3/transactions";

interface WalletVerifyRequest {
  business_id?: string;
  wallet_tx_id?: string;
  transaction_id?: string;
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

function normalizeCurrency(code: string): string {
  const upper = code.trim().toUpperCase();
  return upper === "SLL" ? "SLE" : upper;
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

    let body: WalletVerifyRequest = {};
    try {
      const raw = await req.text();
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      body = typeof parsed === "string"
        ? (JSON.parse(parsed) as WalletVerifyRequest)
        : (parsed as WalletVerifyRequest);
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const businessId = String(body.business_id || "").trim();
    const walletTxId = String(body.wallet_tx_id || "").trim();
    const providerTxId = String(body.transaction_id || "").trim();

    if (!isUuid(businessId)) {
      return jsonResponse({ error: "Valid business_id is required" }, 400);
    }
    if (!isUuid(walletTxId)) {
      return jsonResponse({ error: "Valid wallet_tx_id is required" }, 400);
    }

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
      return jsonResponse({ error: "Forbidden: wallet access required" }, 403);
    }

    // Load funding transaction scoped to this business
    const { data: txData, error: txErr } = await admin
      .from("wallet_transactions")
      .select("*")
      .eq("id", walletTxId)
      .eq("business_id", businessId)
      .maybeSingle();

    if (txErr || !txData) {
      return jsonResponse({ error: "Wallet transaction not found" }, 404);
    }

    const tx = txData as JsonRecord;
    if (String(tx.transaction_type) !== "funding") {
      return jsonResponse({ error: "Only funding transactions can be verified here" }, 400);
    }

    const currentStatus = String(tx.status || "");
    if (currentStatus === "confirmed") {
      return jsonResponse({
        verified: true,
        status: "confirmed",
        already_confirmed: true,
        transaction: tx,
      });
    }

    const provider = String(tx.provider || "monime");
    const expectedAmount = Number(tx.amount) || 0;
    const expectedCurrency = normalizeCurrency(String(tx.currency || "SLE"));

    if (provider === "flutterwave") {
      const flwSecret = getEnv(["FLUTTERWAVE_SECRET_KEY"]);
      if (!flwSecret) {
        return jsonResponse({ error: "Flutterwave credentials are not configured on the server." }, 503);
      }

      const verifyUrl = /^\d+$/.test(providerTxId)
        ? `${FLUTTERWAVE_TX_URL}/${encodeURIComponent(providerTxId)}/verify`
        : `${FLUTTERWAVE_TX_URL}/verify_by_reference?tx_ref=${encodeURIComponent(walletTxId)}`;

      const flwRes = await fetch(verifyUrl, {
        headers: { Authorization: `Bearer ${flwSecret}` },
      });
      const flwData = (await flwRes.json().catch(() => ({}))) as JsonRecord;
      const txn = (flwData.data && typeof flwData.data === "object" ? flwData.data : {}) as JsonRecord;

      if (!flwRes.ok || flwData.status !== "success") {
        return jsonResponse({
          verified: false,
          status: currentStatus,
          message: String(flwData.message || "Payment has not been confirmed by Flutterwave yet."),
          transaction: tx,
        });
      }

      const remoteStatus = String(txn.status || "").toLowerCase();
      const remoteRef = String(txn.tx_ref || "").trim();
      const remoteId = String(txn.id || txn.flw_ref || providerTxId || walletTxId).trim();
      const remoteAmount = Number(txn.amount) || 0;
      const remoteCurrency = normalizeCurrency(String(txn.currency || expectedCurrency));

      if (remoteRef && remoteRef !== walletTxId) {
        return jsonResponse({ error: "Transaction reference mismatch" }, 400);
      }

      if (remoteStatus === "successful") {
        if (remoteCurrency !== expectedCurrency) {
          return jsonResponse({ error: `Currency mismatch: expected ${expectedCurrency}, got ${remoteCurrency}` }, 400);
        }
        if (remoteAmount + 0.01 < expectedAmount) {
          return jsonResponse({ error: `Amount mismatch: expected ${expectedAmount}, got ${remoteAmount}` }, 400);
        }

        const { data: confirmed, error: confirmErr } = await admin.rpc("wallet_confirm_funding", {
          p_wallet_tx_id: walletTxId,
          p_provider_reference: remoteId,
          p_metadata: {
            verified_via: "wallet-verify",
            provider_status: remoteStatus,
            flw_ref: String(txn.flw_ref || ""),
            charged_amount: remoteAmount,
          },
        });
        if (confirmErr) throw confirmErr;

        return jsonResponse({
          verified: true,
          status: "confirmed",
          transaction: confirmed as JsonRecord,
        });
      }

      if (["failed", "cancelled", "canceled"].includes(remoteStatus)) {
        const isCancelled = remoteStatus.startsWith("cancel");
        const reason = String(txn.processor_response || txn.complete_message || (isCancelled ? "Cancelled by user" : "Payment failed at Flutterwave")).slice(0, 300);
        const { data: failed, error: failErr } = await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: walletTxId,
          p_reason: reason,
          p_status: isCancelled ? "cancelled" : "failed",
        });
        if (failErr) throw failErr;

        return jsonResponse({
          verified: false,
          status: isCancelled ? "cancelled" : "failed",
          message: reason,
          transaction: failed as JsonRecord,
        });
      }

      return jsonResponse({
        verified: false,
        status: currentStatus,
        message: "Payment is still processing at Flutterwave.",
        transaction: tx,
      });
    }

    // Monime verification
    const spaceId = getEnv(["MONIME_SPACE_ID", "MONIME_TEST_SPACE_ID"]);
    const accessToken = getEnv(["MONIME_TOKEN", "MONIME_SECRET_TOKEN", "MONIME_TEST_SECRET_TOKEN"]);
    if (!spaceId || !accessToken) {
      return jsonResponse({ error: "Monime credentials are not configured on the server." }, 503);
    }

    const sessionId = String(tx.provider_reference || providerTxId || "").trim();
    if (!sessionId) {
      return jsonResponse({
        verified: false,
        status: currentStatus,
        message: "No Monime session reference found yet.",
        transaction: tx,
      });
    }

    const monimeRes = await fetch(`${MONIME_CHECKOUT_URL}/${encodeURIComponent(sessionId)}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Monime-Space-Id": spaceId,
      },
    });
    const monimeData = (await monimeRes.json().catch(() => ({}))) as JsonRecord;
    const result = (monimeData.result || monimeData.data || {}) as JsonRecord;

    if (!monimeRes.ok || monimeData.success === false) {
      return jsonResponse({
        verified: false,
        status: currentStatus,
        message: String(monimeData.message || "Could not verify Monime checkout session yet."),
        transaction: tx,
      });
    }

    const remoteStatus = String(result.status || "").toLowerCase();
    const remoteRef = String(result.id || sessionId);

    if (["completed", "paid", "successful", "success"].includes(remoteStatus)) {
      const { data: confirmed, error: confirmErr } = await admin.rpc("wallet_confirm_funding", {
        p_wallet_tx_id: walletTxId,
        p_provider_reference: remoteRef,
        p_metadata: {
          verified_via: "wallet-verify",
          provider_status: remoteStatus,
        },
      });
      if (confirmErr) throw confirmErr;

      return jsonResponse({
        verified: true,
        status: "confirmed",
        transaction: confirmed as JsonRecord,
      });
    }

    if (["failed", "expired", "cancelled", "canceled"].includes(remoteStatus)) {
      const isCancelled = remoteStatus.startsWith("cancel");
      const { data: failed, error: failErr } = await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: walletTxId,
        p_reason: isCancelled ? "Cancelled by user" : `Monime session ${remoteStatus}`,
        p_status: isCancelled ? "cancelled" : "failed",
      });
      if (failErr) throw failErr;

      return jsonResponse({
        verified: false,
        status: isCancelled ? "cancelled" : "failed",
        message: `Payment ${remoteStatus}.`,
        transaction: failed as JsonRecord,
      });
    }

    return jsonResponse({
      verified: false,
      status: currentStatus,
      message: "Payment is still awaiting confirmation from Monime.",
      transaction: tx,
    });
  } catch (error: unknown) {
    console.error("wallet-verify error:", error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Wallet verification failed" },
      500,
    );
  }
});
