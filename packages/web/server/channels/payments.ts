/**
 * Stripe Checkout, used only when STRIPE_SECRET_KEY is set; otherwise the portal's in-app checkout
 * records the fee. Session creation, and the webhook's signature check with Web Crypto (Workers
 * have no node:crypto HMAC by default).
 */

export type CheckoutSession = { id: string; url: string };

export function stripeCheckout(secret: string, fetchImpl: typeof fetch = (...a) => fetch(...a)) {
  return {
    async createSession(o: { amountCents: number; caseId: string; token: string; successUrl: string; cancelUrl: string }): Promise<CheckoutSession> {
      const form = new URLSearchParams({
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(o.amountCents),
        "line_items[0][price_data][product_data][name]": "Record-clearing petition, flat fee",
        client_reference_id: o.caseId,
        "metadata[caseId]": o.caseId,
        "metadata[token]": o.token,
        success_url: o.successUrl,
        cancel_url: o.cancelUrl,
      });
      const res = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
        const msg = typeof body?.error?.message === "string" ? body.error.message.slice(0, 300).replaceAll(secret, "[key]") : "";
        throw new Error(`Stripe answered ${res.status}${msg ? `: ${msg}` : ""}`);
      }
      const { id, url } = (await res.json()) as CheckoutSession;
      return { id, url };
    },
  };
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks a `stripe-signature` header (`t=<unix>,v1=<hex>[,v1=<hex>…]`). A malformed header is false. */
export async function verifyStripeSignature(payload: string, header: string, secret: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  let t: number | null = null;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t" && /^\d+$/.test(v)) t = Number(v);
    else if (k === "v1" && /^[0-9a-f]{64}$/i.test(v)) sigs.push(v.toLowerCase());
  }
  if (t === null || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
    const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
    let ok = false;
    for (const s of sigs) ok = sameText(s, expected) || ok;
    return ok;
  } catch {
    return false;
  }
}
