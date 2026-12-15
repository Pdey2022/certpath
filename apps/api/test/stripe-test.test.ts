import { stagingTesterGate, sandboxOrigin } from "../src/security/staging-gate.ts";
import { api } from "../src/index.ts";
import { describe, expect, it, vi } from "vitest";
import { resolvePaymentProvider } from "../src/commerce/provider.ts";

const now = 1800000000000;
const env = {
  PUBLIC_SITE_ORIGIN: "https://127.0.0.1:8787",
  PAYMENT_PROVIDER: "stripe-test",
  STRIPE_TEST_KEY: "sk_test_" + "a".repeat(32),
  COMMERCE_WEBHOOK_SECRET: "whsec_" + "b".repeat(32),
};
const provider = resolvePaymentProvider(env, () => now)!;
const session = {
  id: "cs_test_synthetic", object: "checkout.session", livemode: false,
  mode: "payment", status: "complete", payment_status: "paid", currency: "usd",
  amount_total: 2500, client_reference_id: "test-checkout", expires_at: now / 1000 + 2100,
  url: "https://checkout.stripe.com/c/pay/test",
};

async function sign(raw: string) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(env.COMMERCE_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(now / 1000 + "." + raw));
  const hex = Array.from(new Uint8Array(mac), byte => byte.toString(16).padStart(2,"0")).join("");
  return new Headers({ "Stripe-Signature": "t=" + now / 1000 + ",v1=" + hex });
}

describe("localhost Stripe test provider", () => {
  it("requires an approved HTTPS origin and test credentials", () => {
    expect(provider.live).toBe(false);
    expect(resolvePaymentProvider({ ...env, PUBLIC_SITE_ORIGIN: sandboxOrigin,
      STRIPE_TEST_KEY: "rk_test_" + "a".repeat(32) }, Date.now)?.live).toBe(false);
    expect(resolvePaymentProvider({ ...env, PUBLIC_SITE_ORIGIN: sandboxOrigin,
      STRIPE_TEST_KEY: "rk_live_" + "a".repeat(32) }, Date.now)).toBeNull();
    for (const change of [{ PUBLIC_SITE_ORIGIN: "https://public.example.test" },
      { STRIPE_TEST_KEY: "sk_live_" + "a".repeat(32) }, { COMMERCE_WEBHOOK_SECRET: "" }]) {
      expect(resolvePaymentProvider({ ...env, ...change }, () => now)).toBeNull();
    }
  });
  it("uses the stored amount and idempotency key, and rejects foreign redirects", async () => {
    const input = {
      checkoutId: session.client_reference_id, currency: "USD", totalMinor: 2500,
      lines: [{ sku: "standard-3m" as const, label: "Standard", amountMinor: 2500 }],
      accountRef: "private-id", certificationId: "synthetic", expiresAt: session.expires_at * 1000,
      successUrl: "", cancelUrl: "",
    };
    const mock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(session))
      .mockResolvedValueOnce(Response.json({ ...session, url: "https://other.example.test/" }));
    try {
      expect((await provider.createCheckout(input)).sessionRef).toBe(session.id);
      const request = mock.mock.calls[0]![1]!;
      const outbound = new Request("https://api.stripe.com/v1/checkout/sessions", request);
      expect(outbound.redirect).toBe("manual");
      expect(new Headers(request.headers).get("Idempotency-Key")).toBe(input.checkoutId);
      const params = new URLSearchParams(String(request.body));
      expect(new Headers(request.headers).get("Stripe-Version")).toBe("2026-11-18.endive");
      expect(params.get("allowed_payment_method_types[0]")).toBe("card");
      expect(params.get("managed_payments[enabled]")).toBe("false");
      expect(params.has("payment_method_types[0]")).toBe(false);
      expect(params.get("line_items[0][price_data][unit_amount]")).toBe("2500");
      expect(params.toString()).not.toContain(input.accountRef);
      await expect(provider.createCheckout(input)).rejects.toThrow();
      mock.mockResolvedValueOnce(Response.redirect("https://other.example.test/", 307));
      await expect(provider.createCheckout(input)).rejects.toMatchObject({category: "service"});
      expect(mock).toHaveBeenCalledTimes(3);
    } finally { mock.mockRestore(); }
  });
  it("accepts signed paid test events and rejects altered, stale, unpaid and live events", async () => {
    const raw = JSON.stringify({ id: "evt_test", type: "checkout.session.completed",
      livemode: false, created: now / 1000, data: { object: session } });
    const headers = await sign(raw);
    expect(await provider.verifyEvent(raw, headers, now)).toMatchObject({
      ok: true, event: { currency: "USD", amountMinor: 2500, sessionRef: session.id },
    });
    expect((await provider.verifyEvent(raw+" ", headers, now)).ok).toBe(false);
    expect((await provider.verifyEvent(raw, headers, now + 301000)).ok).toBe(false);
    for (const bad of [raw.replace("paid","unpaid"), raw.replace("false","true"), "{}"]) {
      expect((await provider.verifyEvent(bad, await sign(bad), now)).ok).toBe(false);
    }
  });
});

it("allows Stripe to reach only the staging verifier and rejects forged signatures", async () => {
  const bindings = { ...env, PUBLIC_SITE_ORIGIN: sandboxOrigin,
    STAGING_LEARNER_AUTH_ENABLED: "true", STAGING_TESTER_IPS: "192.0.2.1", COMMERCE_ENABLED: "true" };
  expect(resolvePaymentProvider(bindings, Date.now)?.live).toBe(false);
  const url = sandboxOrigin + "/api/commerce/webhooks/stripe-test";
  const headers = new Headers({ "stripe-signature": "t=1,v1=invalid", "content-type": "application/json" });
  const request = new Request(url, { method: "POST", headers, body: "{}" });
  expect(stagingTesterGate(request, bindings)).toBeNull();
  for (const other of [new Request(url), new Request(url, { headers }),
    new Request(url, { method: "POST" }), ...[url + "/", url + "?a", sandboxOrigin + "/api/admin",
      sandboxOrigin + "/api/commerce/checkouts", url.replace("learner-auth-staging", "certpath-site")]
      .map(x => new Request(x, { method: "POST", headers }))]) {
    expect(stagingTesterGate(other, bindings)?.status).toBe(403);
  }
  for (const change of [{ COMMERCE_ENABLED: "false" }, { PAYMENT_PROVIDER: "fake" },
    { STAGING_LEARNER_AUTH_ENABLED: "false" }, { STAGING_TESTER_IPS: "" }]) {
    expect(stagingTesterGate(request, { ...bindings, ...change })).toBeTruthy();
  }
  const result = await api.fetch(request, bindings);
  expect([400, 401]).toContain(result.status);
});

it("staging checks webhook signatures without any outbound Stripe key", async () => {
  const bindings = { ...env, PUBLIC_SITE_ORIGIN: sandboxOrigin, STRIPE_TEST_KEY: undefined,
    COMMERCE_ENABLED: "true" };
  expect(resolvePaymentProvider(bindings, Date.now)).toBeNull();
  const call = (secret?: string) => api.fetch(new Request(sandboxOrigin + "/api/commerce/webhooks/stripe-test", {
    method: "POST", headers: {"Stripe-Signature":"t=1,v1=invalid","Content-Type":"application/json"}, body:"{}",
  }), { ...bindings, COMMERCE_WEBHOOK_SECRET: secret });
  expect((await call()).status).toBe(503);
  expect([400,401]).toContain((await call(env.COMMERCE_WEBHOOK_SECRET)).status);
});
