import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MONIME_CHECKOUT_URL = "https://api.monime.io/v1/checkout-sessions";
const FLUTTERWAVE_PAYMENTS_URL = "https://api.flutterwave.com/v3/payments";

interface WalletFundRequest {
  business_id?: string;
  amount?: number | string;
  currency?: string;
  provider?: string;
  description?: string;
  idempotency_key?: string;
  origin?: string;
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

function resolveSafeOrigin(req: Request, requestedOrigin?: string): string {
  const candidates = [
    req.headers.get("origin"),
    requestedOrigin,
    req.headers.get("referer"),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return "https://mibuks.com";
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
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

    let body: WalletFundRequest = {};
    try {
      const raw = await req.text();
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      body = typeof parsed === "string" ? (JSON.parse(parsed) as WalletFundRequest) : (parsed as WalletFundRequest);
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const businessId = String(body.business_id || "").trim();
    const amountMajor = Number(body.amount);
    const provider = String(body.provider || "monime").toLowerCase() === "flutterwave" ? "flutterwave" : "monime";
    const rawCurrency = String(body.currency || "SLE").toUpperCase().trim();
    const currency = rawCurrency === "SLL" ? "SLE" : rawCurrency || "SLE";
    const description = String(body.description || "Business wallet top-up").trim().slice(0, 200);
    const idempotencyKey = String(body.idempotency_key || `fund-${businessId}-${crypto.randomUUID()}`).trim().slice(0, 128);

    if (!isUuid(businessId)) {
      return jsonResponse({ error: "Valid business_id is required" }, 400);
    }
    if (!Number.isFinite(amountMajor) || amountMajor <= 0) {
      return jsonResponse({ error: "Amount must be greater than zero" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Authorize: owner, member with 'wallet' page access, or system admin
    const { data: biz } = await admin
      .from("businesses")
      .select("id, owner_id, business_name")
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

    // Create pending funding transaction via atomic service_role RPC
    const { data: txData, error: txError } = await admin.rpc("wallet_create_funding_tx", {
      p_business_id: businessId,
      p_amount: Math.round(amountMajor * 100) / 100,
      p_currency: currency,
      p_provider: provider,
      p_idempotency_key: idempotencyKey,
      p_initiated_by: user.id,
      p_description: description,
      p_metadata: {
        source: "wallet_fund",
        business_name: biz.business_name || "",
        user_email: user.email || "",
      },
    });

    if (txError || !txData) {
      return jsonResponse(
        { error: txError?.message || "Failed to initialize funding transaction" },
        400,
      );
    }

    const tx = txData as JsonRecord;
    const txId = String(tx.id);
    const origin = resolveSafeOrigin(req, body.origin);
    const successUrl = `${origin}/wallet?fund=success&ref=${encodeURIComponent(txId)}`;
    const cancelUrl = `${origin}/wallet?fund=cancelled&ref=${encodeURIComponent(txId)}`;

    if (provider === "monime") {
      const spaceId = getEnv(["MONIME_SPACE_ID", "MONIME_TEST_SPACE_ID"]);
      const accessToken = getEnv(["MONIME_TOKEN", "MONIME_SECRET_TOKEN", "MONIME_TEST_SECRET_TOKEN"]);

      if (!spaceId || !accessToken) {
        await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: txId,
          p_reason: "Monime credentials are not configured on the server.",
          p_status: "failed",
        });
        return jsonResponse({ error: "Monime wallet funding is not configured yet." }, 503);
      }

      const amountMinor = Math.round(amountMajor * 100);
      const monimePayload = {
        name: `Wallet Top-Up (${biz.business_name || "MiBuks"})`,
        description,
        reference: txId,
        successUrl,
        cancelUrl,
        lineItems: [
          {
            type: "custom",
            name: description,
            quantity: 1,
            price: { currency, value: amountMinor },
            reference: txId,
          },
        ],
        metadata: {
          source: "wallet_fund",
          wallet_tx_id: txId,
          business_id: businessId,
          supabase_user_id: user.id,
          amount: String(Math.round(amountMajor * 100) / 100),
          currency,
        },
      };

      const monimeRes = await fetch(MONIME_CHECKOUT_URL, {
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
          messages[0] || monimeData.message || monimeData.error || `Monime request failed (${monimeRes.status})`,
        );
        await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: txId,
          p_reason: errMsg,
          p_status: "failed",
        });
        return jsonResponse({ error: errMsg }, 400);
      }

      const result = (monimeData.result || monimeData.data || monimeData) as JsonRecord;
      const checkoutUrl = String(result.redirectUrl || result.redirect_url || "");
      const sessionId = String(result.id || "");

      if (sessionId) {
        await admin
          .from("wallet_transactions")
          .update({
            provider_reference: sessionId,
            status: "processing",
          })
          .eq("id", txId);
      }

      return jsonResponse({
        success: true,
        provider: "monime",
        transaction: { ...tx, provider_reference: sessionId || null, status: sessionId ? "processing" : tx.status },
        checkout_url: checkoutUrl || null,
        session_id: sessionId || null,
      });
    }

    // Flutterwave funding flow
    const flwSecret = getEnv(["FLUTTERWAVE_SECRET_KEY"]);
    if (!flwSecret) {
      await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: txId,
        p_reason: "Flutterwave credentials are not configured on the server.",
        p_status: "failed",
      });
      return jsonResponse({ error: "Flutterwave wallet funding is not configured yet." }, 503);
    }

    const flwPayload = {
      tx_ref: txId,
      amount: Math.round(amountMajor * 100) / 100,
      currency: currency === "SLE" ? "SLL" : currency,
      redirect_url: successUrl,
      customer: {
        email: user.email || "owner@mibuks.com",
        name: biz.business_name || user.email || "MiBuks Business",
      },
      customizations: {
        title: "MiBuks Business Wallet",
        description,
      },
      meta: {
        source: "wallet_fund",
        wallet_tx_id: txId,
        business_id: businessId,
        supabase_user_id: user.id,
        amount: String(Math.round(amountMajor * 100) / 100),
      },
    };

    const flwRes = await fetch(FLUTTERWAVE_PAYMENTS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${flwSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(flwPayload),
    });

    const flwData = (await flwRes.json().catch(() => ({}))) as JsonRecord;
    const flwInner = (flwData.data || {}) as JsonRecord;
    const flwLink = String(flwInner.link || "");

    if (!flwRes.ok || flwData.status !== "success" || !flwLink) {
      const errMsg = String(flwData.message || `Flutterwave request failed (${flwRes.status})`);
      await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: txId,
        p_reason: errMsg,
        p_status: "failed",
      });
      return jsonResponse({ error: errMsg }, 400);
    }

    await admin
      .from("wallet_transactions")
      .update({
        provider_reference: txId,
        status: "processing",
      })
      .eq("id", txId);

    return jsonResponse({
      success: true,
      provider: "flutterwave",
      transaction: { ...tx, provider_reference: txId, status: "processing" },
      checkout_url: flwLink,
      session_id: txId,
    });
  } catch (error: unknown) {
    console.error("wallet-fund error:", error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Wallet funding failed" },
      500,
    );
  }
});
