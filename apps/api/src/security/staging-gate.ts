export const sandboxOrigin = "https://learner-auth-staging.certpath.workers.dev";

export interface StagingGateBindings {
  PUBLIC_SITE_ORIGIN?: string;
  STAGING_LEARNER_AUTH_ENABLED?: string;
  COMMERCE_ENABLED?: string;
  PAYMENT_PROVIDER?: string;
  STAGING_TESTER_IPS?: string;
}

export function isStagingLocalTestOrigin(
  value: string | undefined,
): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.origin === value &&
      url.protocol === "https:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

export function stagingTesterGate(
  request: { headers: Headers; method?: string; url?: string },
  bindings: StagingGateBindings,
): Response | null {
  const allowedIps = bindings.STAGING_TESTER_IPS?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  if (!allowedIps?.length) {
    return new Response(null, {
      headers: { "Cache-Control": "no-store" },
      status: 503,
    });
  }
  // Only this exact external POST can reach Stripe signature verification.
  if (
    bindings.PUBLIC_SITE_ORIGIN === sandboxOrigin &&
    bindings.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    bindings.COMMERCE_ENABLED === "true" &&
    bindings.PAYMENT_PROVIDER === "stripe-test" &&
    request.method === "POST" &&
    request.url === sandboxOrigin + "/api/commerce/webhooks/stripe-test" &&
    request.headers.has("stripe-signature")
  ) return null;
  const clientIp = request.headers.get("cf-connecting-ip");
  if (!clientIp || !allowedIps.includes(clientIp)) {
    return new Response(null, {
      headers: { "Cache-Control": "no-store" },
      status: 403,
    });
  }
  return null;
}
