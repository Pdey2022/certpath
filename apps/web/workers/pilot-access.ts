import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

// Public identifiers for the Access application attached to learner-auth-staging.
const issuer = "https://royal-wave-d584.cloudflareaccess.com";
const audience = "e5e3f522222d765034187a003181d75a152d23b68a2f96e6671720fed4970f32";
const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));

export async function verifyPilotAccess(
  request: Request,
  nativeAudience: string | undefined,
  resolveKey: JWTVerifyGetKey = keys,
): Promise<boolean> {
  if (new URL(request.url).origin !== "https://learner-auth-staging.certpath.workers.dev") return false;
  if (nativeAudience) return nativeAudience === audience;
  return (await verifiedRecoveryIdentity(request, resolveKey)) !== null;
}

// Audience alone identifies an application, never a learner.
export async function verifiedRecoveryIdentity(request: Request, resolveKey: JWTVerifyGetKey = keys) {
  const identity = await verifiedPilotMailbox(request, resolveKey);
  return identity && { issuer: identity.issuer, subject: identity.subject };
}

export async function verifiedPilotMailbox(request: Request, resolveKey: JWTVerifyGetKey = keys) {
  if (new URL(request.url).origin !== "https://learner-auth-staging.certpath.workers.dev") return null;
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) return null;
  try {
    const { payload } = await jwtVerify(assertion, resolveKey, {
      issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp", "sub", "email"],
    });
    return payload.type === "app" && typeof payload.email === "string" && !!payload.email &&
      typeof payload.sub === "string" && payload.sub.trim().length > 0
      ? { issuer, subject: payload.sub, email: payload.email.trim().toLowerCase() } : null;
  } catch {
    // Never log the assertion, claims or signing-key errors.
    return null;
  }
}

export async function verifyStaffAccess(request: Request, staffAudience: string,
  resolveKey: JWTVerifyGetKey = keys): Promise<boolean> {
  if (new URL(request.url).origin !== "https://learner-auth-staging.certpath.workers.dev" ||
      !/^[0-9a-f]{64}$/.test(staffAudience) || staffAudience === audience) return false;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, resolveKey, {
      issuer, audience: staffAudience, algorithms: ["RS256"], requiredClaims: ["exp", "sub", "email"],
    });
    return payload.type === "app" && typeof payload.sub === "string" && !!payload.sub.trim() &&
      typeof payload.email === "string" && !!payload.email.trim();
  } catch {
    return false;
  }
}
