import { usesStagingAdminAccess } from "./admin-gate.ts";

export const sandboxOrigin = "https://learner-auth-staging.certpath.workers.dev";

export interface StagingGateBindings {
  PUBLIC_SITE_ORIGIN?: string;
  STAGING_STUDENT_MOBILITY?: string;
  STAGING_ADMIN_ACCESS?: string;
  // Request-local marker supplied by the staging Worker, never an HTTP header.
  verifiedPilotAccess?: boolean;
  STAGING_GENERATED_ACCOUNTS?: string;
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

export function studentMobility(env: StagingGateBindings): boolean {
  return env.PUBLIC_SITE_ORIGIN === sandboxOrigin &&
    env.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    env.STAGING_GENERATED_ACCOUNTS === "true" &&
    env.STAGING_STUDENT_MOBILITY === "true";
}

// Exact student routes only. Admin, webhooks, development
// tooling and unrecognised paths retain their independent restrictions.
function studentRoute(url: URL, method: string | undefined): boolean {
  if (url.origin !== sandboxOrigin) return false;
  if (method === "GET" && url.pathname === "/api/auth/staging/recovery/status") return true;
  if (method === "POST" && /^\/api\/auth\/staging\/recovery\/(start-binding|confirm-binding|request|confirm)$/.test(url.pathname)) return true;
  const p = url.pathname;
  if (method === "GET" || method === "HEAD") {
    // Match the learner navigation and React Router data requests. Keep
    // development controls and unknown subpaths out of the mobile surface.
    const path = p.replace(/\.data$/, "");
    const page = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
    if (["/", "/sign-in", "/exams", "/app", "/app/home",
      "/app/practice", "/app/practice/setup", "/app/practice/session",
      "/app/progress", "/app/account"].includes(page)) return true;
    if (/^\/app\/(practice|mock|adaptive|exam)\/live$/.test(page)) return true;
    if (/^\/app\/exams(?:\/(cissp|cism)(?:\/(practice|mock(?:\/active)?|history|pro(?:\/preview(?:\/session)?)?))?)?$/.test(page)) return true;
    if (p === "/__manifest" || p === "/_root.data") return true;
    if (["/api/auth/staging/preflight", "/api/auth/staging/csrf",
      "/api/auth/google/preflight", "/api/auth/session/csrf"].includes(p)) return true;
    if (/^\/api\/commerce\/(shop|offers|receipts(\/[a-zA-Z0-9_-]+)?|checkouts\/[a-zA-Z0-9_-]+)$/.test(p)) return true;
  } else if (method === "POST") {
    if (["/api/auth/staging/register-pilot", "/api/auth/staging/sign-in", "/api/auth/session/logout", "/api/commerce/trial", "/api/commerce/checkouts"].includes(p)) return true;
    if (/^\/api\/commerce\/checkouts\/[a-zA-Z0-9_-]+\/refund$/.test(p)) return true;
  } else return false;
  return /^\/api\/practice\/[a-zA-Z0-9_/-]+$/.test(p);
}

export function stagingTesterGate(
  request: { headers: Headers; method?: string; url?: string },
  bindings: StagingGateBindings,
): Response | null {
  if (request.url && usesStagingAdminAccess(new URL(request.url), bindings)) {
    if (bindings.verifiedPilotAccess === true) return null;
    return new Response("Staff Access verification failed (CP-403-STAFF).", {
      status: 403,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  if (studentMobility(bindings) && request.url &&
    studentRoute(new URL(request.url), request.method)) {
    if (bindings.verifiedPilotAccess === true) return null;
    return new Response("CertPath could not verify the student pilot session. Please report CP-403-A to the pilot administrator.", { status: 403, headers: {
      "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
    } });
  }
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
