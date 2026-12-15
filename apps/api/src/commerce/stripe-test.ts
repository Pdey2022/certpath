import { sandboxOrigin } from "../security/staging-gate.ts";

// Local and private staging Checkout sandbox only. No recurring prices, production credentials or refunds.
import type { PaymentProvider, PaymentProviderBindings } from "./provider.ts";

const encode = (value: string) => new TextEncoder().encode(value);

async function authentic(secret: string, payload: string, signatures: string[]) {
  const key = await crypto.subtle.importKey("raw", encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const signature of signatures) {
    if (!/^[a-f0-9]{64}$/.test(signature)) continue;
    const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, encode(payload))) return true;
  }
  return false;
}

export class SandboxCheckoutError extends Error {
  constructor(readonly category: "expiry" | "credentials" | "permission" | "parameters" | "network" | "response" | "service") {
    super("Sandbox checkout unavailable");
  }
}

export function stripeTestProvider(
  bindings: PaymentProviderBindings, clock: () => number,
  webhookOnly = false,
): PaymentProvider | null {
  const { STRIPE_TEST_KEY: apiKey, COMMERCE_WEBHOOK_SECRET: secret,
    PUBLIC_SITE_ORIGIN: origin } = bindings;
  if (bindings.PAYMENT_PROVIDER !== "stripe-test" ||
      (origin !== "https://127.0.0.1:8787" && origin !== sandboxOrigin) ||
      (webhookOnly ? origin !== sandboxOrigin : !apiKey || !/^(?:sk|rk)_test_[a-zA-Z0-9]{16,}$/.test(apiKey)) ||
      !secret || !/^whsec_[a-zA-Z0-9]{32,}$/.test(secret)) return null;

  return {
    name: "stripe-test",
    live: false,
    async createCheckout(input) {
      if (webhookOnly || !apiKey) throw new Error("Checkout disabled");
      const expiry = Math.floor(input.expiresAt / 1000);
      if (expiry * 1000 - clock() < 1800000) throw new SandboxCheckoutError("expiry");
      if (input.currency !== "USD" ||
          !input.lines.length || input.lines.some(line => !Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0) ||
          input.lines.reduce((n, line) => n + line.amountMinor, 0) !== input.totalMinor) {
        throw new Error("Invalid sandbox checkout");
      }
      const returnUrl = origin + "/app/home";
      const body = new URLSearchParams({
        mode: "payment", "managed_payments[enabled]": "false", "allowed_payment_method_types[0]": "card",
        client_reference_id: input.checkoutId, expires_at: String(expiry),
        success_url: returnUrl, cancel_url: returnUrl,
      });
      input.lines.forEach((line, index) => {
        const prefix = "line_items[" + index + "]";
        body.set(prefix + "[quantity]", "1");
        body.set(prefix + "[price_data][currency]", "usd");
        body.set(prefix + "[price_data][unit_amount]", String(line.amountMinor));
        body.set(prefix + "[price_data][product_data][name]", line.label);
      });
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        // Never forward credentials. The non-2xx check below rejects all redirects.
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(12000),
        headers: { "Stripe-Version": "2026-11-18.endive", Authorization: "Bearer " + apiKey, "Idempotency-Key": input.checkoutId },
        body,
      }).catch(() => { throw new SandboxCheckoutError("network"); });
      if (!response.ok) {
        throw new SandboxCheckoutError(response.status === 401 ? "credentials" :
          response.status === 403 ? "permission" : response.status === 400 ? "parameters" : "service");
      }
      const session = await response.json() as Record<string, unknown>;
      if (session.livemode !== false || typeof session.id !== "string" ||
          !/^cs_test_[a-zA-Z0-9]+$/.test(session.id) ||
          session.client_reference_id !== input.checkoutId || session.expires_at !== expiry ||
          session.amount_total !== input.totalMinor || session.currency !== "usd" ||
          typeof session.url !== "string" || !session.url.startsWith("https://checkout.stripe.com/")) {
        throw new SandboxCheckoutError("response");
      }
      return { sessionRef: session.id, redirectUrl: session.url, expiresAt: expiry * 1000 };
    },
    async verifyEvent(raw, headers, now) {
      try {
        const header = headers.get("stripe-signature") ?? "";
        if (header.length > 2048) return { ok: false, reason: "invalid-signature" };
        const parts = header.split(",").map(piece => piece.trim());
        const times = parts.filter(piece => piece.startsWith("t="));
        const stamp = times[0]?.slice(2) ?? "";
        const signatures = parts.filter(piece => piece.startsWith("v1=")).map(piece => piece.slice(3));
        if (times.length !== 1 || !/^\d{10}$/.test(stamp) ||
            !await authentic(secret, stamp + "." + raw, signatures)) {
          return { ok: false, reason: "invalid-signature" };
        }
        if (Math.abs(now - Number(stamp) * 1000) > 300000) return { ok: false, reason: "stale" };
        const event = JSON.parse(raw);
        const session = event.data.object;
        if (event.type !== "checkout.session.completed" || event.livemode !== false ||
            typeof event.id !== "string" || !/^evt_[a-zA-Z0-9]+$/.test(event.id) ||
            !Number.isSafeInteger(event.created * 1000) || typeof event.created !== "number" ||
            event.created <= 0 || session.livemode !== false || session.object !== "checkout.session" ||
            session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid" ||
            typeof session.id !== "string" || !/^cs_test_[a-zA-Z0-9]+$/.test(session.id) ||
            typeof session.client_reference_id !== "string" || !session.client_reference_id ||
            !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0 ||
            session.currency !== "usd") return { ok: false, reason: "malformed" };
        return { ok: true, event: {
          kind: "checkout.completed", sessionRef: session.id, checkoutId: session.client_reference_id,
          eventId: event.id, currency: "USD", amountMinor: session.amount_total,
          occurredAt: event.created * 1000,
        } };
      } catch {
        return { ok: false, reason: "malformed" };
      }
    },
    async refund() { return { status: "rejected", reason: "sandbox_refunds_disabled" }; },
  };
}
