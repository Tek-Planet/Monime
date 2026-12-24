import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "content-type, monime-signature, x-monime-signature, verif-hash",
};

interface JsonRecord {
  [key: string]: unknown;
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

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function verifyMonimeSignature(
  secret: string,
  bodyText: string,
  headerSignature: string,
): Promise<boolean> {
  let timestamp = "";
  let providedSig = "";

  if (headerSignature.includes("t=") && headerSignature.includes("v1=")) {
    for (const part of headerSignature.split(",")) {
      const trimmed = part.trim();
      if (trimmed.startsWith("t=")) timestamp = trimmed.slice(2);
      else if (trimmed.startsWith("v1=")) providedSig = trimmed.slice(3);
    }
  } else {
    providedSig = headerSignature.trim();
  }

  if (!providedSig) return false;

  const candidates: string[] = [];
  if (timestamp) {
    candidates.push(`${timestamp}.${bodyText}`);
    candidates.push(`${timestamp}${bodyText}`);
  }
  candidates.push(bodyText);

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  for (const candidate of candidates) {
    const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(candidate));
    const sigBytes = new Uint8Array(sigBuffer);

    let binary = "";
    for (let i = 0; i < sigBytes.byteLength; i++) {
      binary += String.fromCharCode(sigBytes[i]);
    }
    const base64 = btoa(binary);
    const hex = Array.from(sigBytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    if (constantTimeEquals(base64, providedSig)) return true;
    if (constantTimeEquals(hex, providedSig.toLowerCase())) return true;
    if (constantTimeEquals(`sha256=${hex}`, providedSig.toLowerCase())) return true;
  }

  return false;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }

    const bodyText = await req.text();
    let payload: JsonRecord = {};
    try {
      payload = JSON.parse(bodyText) as JsonRecord;
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const flwVerifHash = req.headers.get("verif-hash") || req.headers.get("Verif-Hash") || "";
    const monimeSig =
      req.headers.get("monime-signature") ||
      req.headers.get("Monime-Signature") ||
      req.headers.get("x-monime-signature") ||
      req.headers.get("X-Monime-Signature") ||
      "";

    const isFlutterwave = Boolean(flwVerifHash) || Boolean(payload.event && String(payload.event).includes("charge.") || String(payload.event || "").includes("transfer."));
    const provider: "flutterwave" | "monime" = isFlutterwave && !monimeSig ? "flutterwave" : "monime";

    // Strict signature verification before touching database
    if (provider === "flutterwave") {
      const expectedHash = Deno.env.get("FLUTTERWAVE_WEBHOOK_HASH")?.trim();
      if (!expectedHash) {
        return jsonResponse({ error: "Flutterwave webhook secret not configured" }, 503);
      }
      if (!flwVerifHash || !constantTimeEquals(expectedHash, flwVerifHash.trim())) {
        return jsonResponse({ error: "Invalid Flutterwave webhook signature" }, 401);
      }
    } else {
      const expectedSecret = Deno.env.get("MONIME_WEBHOOK_SECRET")?.trim();
      if (!expectedSecret) {
        return jsonResponse({ error: "Monime webhook secret not configured" }, 503);
      }
      if (!monimeSig) {
        return jsonResponse({ error: "Missing Monime webhook signature" }, 401);
      }
      const valid = await verifyMonimeSignature(expectedSecret, bodyText, monimeSig);
      if (!valid) {
        return jsonResponse({ error: "Invalid Monime webhook signature" }, 401);
      }
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const data = (payload.data && typeof payload.data === "object" ? payload.data : {}) as JsonRecord;
    const eventObj = (payload.event && typeof payload.event === "object" ? payload.event : null) as JsonRecord | null;
    const eventName = eventObj
      ? String(eventObj.name || "").toLowerCase()
      : String(payload.event || "").toLowerCase();

    const metadata = (
      (provider === "flutterwave" ? data.meta : data.metadata) &&
      typeof (provider === "flutterwave" ? data.meta : data.metadata) === "object"
        ? (provider === "flutterwave" ? data.meta : data.metadata)
        : {}
    ) as JsonRecord;

    const rawStatus = String(data.status || "").toLowerCase();
    const candidateId = String(
      metadata.wallet_tx_id ||
        (provider === "flutterwave" ? data.tx_ref : data.reference) ||
        data.reference ||
        "",
    ).trim();
    const providerRef = String(
      data.id || (provider === "flutterwave" ? data.flw_ref || data.tx_ref : data.reference) || "",
    ).trim();

    // Locate wallet transaction by UUID or provider reference
    let txRow: JsonRecord | null = null;
    if (candidateId && isUuid(candidateId)) {
      const { data: found } = await admin
        .from("wallet_transactions")
        .select("*")
        .eq("id", candidateId)
        .maybeSingle();
      if (found) txRow = found as JsonRecord;
    }

    if (!txRow && providerRef) {
      const { data: found } = await admin
        .from("wallet_transactions")
        .select("*")
        .eq("provider", provider)
        .eq("provider_reference", providerRef)
        .maybeSingle();
      if (found) txRow = found as JsonRecord;
    }

    if (!txRow) {
      return jsonResponse({
        received: true,
        ignored: true,
        reason: "No matching wallet transaction found",
      });
    }

    const txId = String(txRow.id);
    const txType = String(txRow.transaction_type || "");
    const failureReason = String(
      data.complete_message || data.failure_reason || data.message || "Payment failed at provider",
    ).slice(0, 300);

    const isSuccess =
      eventName.endsWith(".paid") ||
      eventName.endsWith(".completed") ||
      eventName.endsWith(".successful") ||
      ["paid", "successful", "completed", "success"].includes(rawStatus);

    const isCancelled =
      eventName.endsWith(".cancelled") ||
      eventName.endsWith(".canceled") ||
      ["cancelled", "canceled"].includes(rawStatus);

    const isFailed =
      eventName.endsWith(".failed") ||
      eventName.endsWith(".expired") ||
      ["failed", "error", "expired", "reversed"].includes(rawStatus);

    if (txType === "funding") {
      if (isSuccess) {
        const { data: confirmed, error: confirmErr } = await admin.rpc("wallet_confirm_funding", {
          p_wallet_tx_id: txId,
          p_provider_reference: providerRef || null,
          p_metadata: { webhook_event: eventName, webhook_status: rawStatus },
        });
        if (confirmErr) throw confirmErr;
        return jsonResponse({ received: true, action: "funding_confirmed", transaction: confirmed as JsonRecord });
      }
      if (isFailed || isCancelled) {
        const { data: failed, error: failErr } = await admin.rpc("wallet_fail_payout", {
          p_wallet_tx_id: txId,
          p_reason: isCancelled ? "Cancelled by user" : failureReason,
          p_status: isCancelled ? "cancelled" : "failed",
        });
        if (failErr) throw failErr;
        return jsonResponse({ received: true, action: "funding_failed", transaction: failed as JsonRecord });
      }
      return jsonResponse({ received: true, action: "noop", status: rawStatus, event: eventName });
    }

    // Payout or advance_payout
    if (isSuccess) {
      const { data: confirmed, error: confirmErr } = await admin.rpc("wallet_confirm_payout", {
        p_wallet_tx_id: txId,
        p_provider_reference: providerRef || null,
        p_metadata: { webhook_event: eventName, webhook_status: rawStatus },
      });
      if (confirmErr) throw confirmErr;
      return jsonResponse({ received: true, action: "payout_confirmed", transaction: confirmed as JsonRecord });
    }

    if (isFailed || isCancelled) {
      const { data: failed, error: failErr } = await admin.rpc("wallet_fail_payout", {
        p_wallet_tx_id: txId,
        p_reason: isCancelled ? "Payout cancelled" : failureReason,
        p_status: isCancelled ? "cancelled" : "failed",
      });
      if (failErr) throw failErr;
      return jsonResponse({ received: true, action: "payout_failed_released", transaction: failed as JsonRecord });
    }

    return jsonResponse({ received: true, action: "noop", status: rawStatus, event: eventName });
  } catch (error: unknown) {
    console.error("wallet-webhook error:", error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Webhook processing failed" },
      500,
    );
  }
});
