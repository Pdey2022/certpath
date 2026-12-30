export interface AdminGateBindings {
  PUBLIC_SITE_ORIGIN?: string;
  STAGING_LEARNER_AUTH_ENABLED?: string;
  STAGING_ADMIN_ACCESS?: string;
  verifiedPilotAccess?: boolean;
  STAGING_STAFF_ACCESS_AUD?: string;
  verifiedStaffAccess?: boolean;
  verifiedPilotStaff?: boolean;
  STAFF_MFA_ALLOWED_METHODS?: string;
  ADMIN_TESTER_IPS?: string;
  ADMIN_TESTER_LOCAL?: string;
}

const adminSurfacePrefixes = ["/admin", "/api/admin"] as const;

export function isAdminSurfacePath(pathname: string): boolean {
  return pathname === "/admin.data" || adminSurfacePrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isLoopbackRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

function gateResponse(status: 403 | 503): Response {
  return new Response(null, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

// Both the staging perimeter and the staff router must reach the same
// decision. The staging Worker sets verifiedPilotAccess per request after
// checking the Access app audience or JWT. Never accept a browser header here.
export function usesStagingAdminAccess(
  url: URL,
  bindings: AdminGateBindings,
): boolean {
  return url.origin === "https://learner-auth-staging.certpath.workers.dev" &&
    bindings.PUBLIC_SITE_ORIGIN === url.origin &&
    bindings.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    bindings.STAGING_ADMIN_ACCESS === "true" &&
    isAdminSurfacePath(url.pathname);
}

export function stagingAdminSurface(url: URL) {
  return url.origin === "https://learner-auth-staging.certpath.workers.dev" &&
    isAdminSurfacePath(url.pathname);
}

// Both the Worker and staff router enforce this before session and MFA checks.
export function stagingAdminGate(url: URL, headers: Headers, bindings: AdminGateBindings) {
  if (!usesStagingAdminAccess(url, bindings) || bindings.verifiedPilotAccess !== true)
    return gateResponse(403);
  if (bindings.STAGING_STAFF_ACCESS_AUD !== undefined)
    return bindings.verifiedStaffAccess === true ? null : gateResponse(403);
  return checkAdminIp(headers, bindings, false);
}

export function adminTesterGate(
  request: Request,
  bindings: AdminGateBindings,
): Response | null {
  const url = new URL(request.url);
  if (url.origin === "https://staff.certpath.uk") {
    return isAdminSurfacePath(url.pathname) && bindings.PUBLIC_SITE_ORIGIN === url.origin &&
      bindings.verifiedPilotStaff === true && bindings.STAFF_MFA_ALLOWED_METHODS === "totp"
      ? null : gateResponse(403);
  }
  if (stagingAdminSurface(url)) return stagingAdminGate(url, request.headers, bindings);
  return checkAdminIp(request.headers, bindings,
    bindings.ADMIN_TESTER_LOCAL === "true" && isLoopbackRequest(request));
}

function checkAdminIp(headers: Headers, bindings: AdminGateBindings, local: boolean) {
  const allowedIps = bindings.ADMIN_TESTER_IPS?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  if (!allowedIps?.length) return gateResponse(503);

  const clientIp = headers.get("cf-connecting-ip")?.trim();
  if (clientIp) {
    return allowedIps.includes(clientIp) ? null : gateResponse(403);
  }
  if (local) {
    return null;
  }
  return gateResponse(403);
}
