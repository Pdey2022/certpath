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
  return signedMailbox(request, audience, resolveKey);
}

export async function verifyRehearsal(request: Request, expected: string | undefined,
  recipient: string, resolveKey: JWTVerifyGetKey = keys) {
  if (new URL(request.url).origin !== "https://app.certpath.uk" || !expected ||
      !/^[0-9a-f]{64}$/.test(expected) || expected === audience ||
      expected === "07bb5e0115e1feefb4e61a57eea30d7642afb2d820b5c036c389063c4ca54277") return false;
  const identity = await signedMailbox(request, expected, resolveKey);
  return !!recipient && identity?.email === recipient;
}

async function signedMailbox(request: Request, audience: string, resolveKey: JWTVerifyGetKey) {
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

export const pilotStaffOrigin = "https://staff.certpath.uk";
const pilotStaffAudience = "f63739fec9e4dd5c9b03d593147a42eb43bc063e8cdf7125a1a78f59ecfa48c1";

export async function verifyPilotStaff(request:Request, owner:string|undefined, resolveKey:JWTVerifyGetKey=keys) {
  if (!owner || new URL(request.url).origin !== pilotStaffOrigin) return false;
  const identity=await signedMailbox(request,pilotStaffAudience,resolveKey);
  return !!identity && identity.email===owner;
}
