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
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) return false;
  try {
    const { payload } = await jwtVerify(assertion, resolveKey, {
      issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp", "sub", "email"],
    });
    return payload.type === "app" && typeof payload.email === "string" && !!payload.email;
  } catch {
    // Never log the assertion, claims or signing-key errors.
    return false;
  }
}
