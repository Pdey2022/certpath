import { pilotRecovery } from "./security/pilot-recovery.ts";
import { readJsonBody, validRequestOrigin } from "./security/local-learner-request.ts";
import { opaqueCookieToken, createCsrfToken, constantTimeEqual } from "./security/http-session.ts";
import { Hono } from "hono";
import { healthResponseSchema } from "@certpath/contracts";
import { protectedContentApi } from "./protected-content.ts";
import { learnerPracticeApi } from "./learner-practice.ts";
import { createCognitoLearnerSandboxApi } from "./cognito-learner-sandbox.ts";
import { createLearnerEmailSignInApi } from "./learner-email-sign-in.ts";
import { LocalTestMailAdapter } from "./local-test-mail.ts";
import {
  createApplicationSessionApi,
  createLocalLearnerAuthApi,
  createStagingLearnerAuthApi,
  stagingLearnerAuthOrigin,
  type StagingPasswordVerifier,
} from "./local-learner-auth.ts";
import { createGoogleLearnerAuthApi } from "./learner-google-oidc.ts";
import {
  createStaffAuthApi,
  type StaffPasswordVerifier,
} from "./staff-auth.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { createLambdaPasswordVerifier } from "./security/lambda-password-verifier.ts";
import { adminLearnersApi } from "./admin-learners.ts";
import { createAdminCommerceApi } from "./admin-commerce.ts";
import { createCommerceApi, createCommerceWebhookApi } from "./commerce/http.ts";
import { createPilotEventsApi } from "./analytics/pilot-events.ts";
import {
  isStagingLocalTestOrigin,
  stagingTesterGate,
} from "./security/staging-gate.ts";
import type { PaymentProvider } from "./commerce/provider.ts";

type ApiBindings = {
  verifiedPilotAccess?: boolean;
  recoveryIdentity?: { issuer: string; subject: string } | null;
  PILOT_CAMPAIGN_ADMIN?: string;
  PILOT_COUPONS_ENABLED?: string;
  PILOT_REGISTRATION_LIMIT?: string;
  DB: SecurityDatabase;
  PUBLIC_SITE_ORIGIN?: string;
  STAFF_MFA_MAX_AGE_MS?: string;
  STAFF_MFA_ALLOWED_METHODS?: string;
  STAFF_MFA_SEAL_KEY?: string;
  CSRF_HMAC_SECRET?: string;
  LOCAL_LEARNER_AUTH_ENABLED?: string;
  LOCAL_LEARNER_EMAIL_LINK_ENABLED?: string;
  LOCAL_TEST_MAIL_ENABLED?: string;
  LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET?: string;
  STAFF_RATE_LIMIT_HMAC_SECRET?: string;
  ADMIN_TESTER_IPS?: string;
  ADMIN_TESTER_ASSURANCE?: string;
  ADMIN_TESTER_LOCAL?: string;
  STAGING_LEARNER_AUTH_ENABLED?: string;
  STAGING_TESTER_IPS?: string;
  STAGING_STUDENT_MOBILITY?: string;
  STAGING_GENERATED_ACCOUNTS?: string;
  STAGING_AUTH_RATE_LIMIT_HMAC_SECRET?: string;
  STAGING_LEARNER_EMAIL?: string;
  LEARNER_GOOGLE_OIDC_ENABLED?: string;
  GOOGLE_OIDC_CLIENT_ID?: string;
  GOOGLE_OIDC_CLIENT_SECRET?: string;
  GOOGLE_OIDC_REDIRECT_URI?: string;
  GOOGLE_OIDC_TRANSACTION_KEY?: string;
  STAGING_LOCAL_TEST?: string;
  STAGING_LAMBDA_TEST_STUB?: {
    fetch(input: URL | RequestInfo, init?: RequestInit): Promise<Response>;
  };
  AWS_ACCESS_KEY_ID?: string;
  AWS_REGION?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_SESSION_TOKEN?: string;
  LAMBDA_FUNCTION_URL?: string;
  COGNITO_LEARNER_SANDBOX_ENABLED?: string;
  COGNITO_LEARNER_ALLOWED_CLIENT_IPS?: string;
  COGNITO_LEARNER_ISSUER?: string;
  COGNITO_LEARNER_DOMAIN?: string;
  COGNITO_LEARNER_CALLBACK_URL?: string;
  COGNITO_LEARNER_CLIENT_ID?: string;
  COMMERCE_ENABLED?: string;
  PAYMENT_PROVIDER?: string;
  COMMERCE_WEBHOOK_SECRET?: string;
  LOCAL_COMMERCE_DEV_TOOLS?: string;
  PILOT_EVENTS_ENABLED?: string;
  PILOT_SERVER_EVENTS_ENABLED?: string;
  COGNITO_LEARNER_TRANSACTION_ENCRYPTION_KEY?: string;
};

export function createApi(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  stagingVerifier?: StagingPasswordVerifier,
  staffVerifier?: StaffPasswordVerifier,
  paymentProvider?: PaymentProvider,
  recovery?: Parameters<typeof pilotRecovery>[1],
) {
  const application = new Hono<{ Bindings: ApiBindings }>().basePath("/api");
  const localTestMail = new LocalTestMailAdapter();
  const verifyStagingPassword =
    stagingVerifier ??
    createLambdaPasswordVerifier(fetcher, () => new Date(now()));

  application.use("*", async (context, next) => {
    if (context.env?.STAGING_LEARNER_AUTH_ENABLED === "true") {
      const allowedOrigin =
        context.env.PUBLIC_SITE_ORIGIN === stagingLearnerAuthOrigin ||
        (context.env.STAGING_LOCAL_TEST === "true" &&
          isStagingLocalTestOrigin(context.env.PUBLIC_SITE_ORIGIN));
      if (!allowedOrigin) {
        return context.json(
          { error: { code: "service_unavailable" } },
          503,
        );
      }
      const rejected = stagingTesterGate(context.req.raw, context.env);
      if (rejected) return rejected;
    }
    await next();
  });

  // The default Worker supplies no delivery adapter. Only a server-created
  // configuration can opt in, independently of ordinary staging sign-in.
  application.all("/auth/staging/recovery/:action", async c => {
    c.header("Cache-Control", "private, no-store");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Robots-Tag", "noindex, nofollow");
    const env = c.env;
    const access = env.recoveryIdentity;
    const req = c.req.raw;
    const origin = stagingLearnerAuthOrigin;
    const action = c.req.param("action");
    const secret = env.CSRF_HMAC_SECRET;
    if (!recovery?.enabled || !access || env.verifiedPilotAccess !== true ||
        !access.subject || access.subject !== recovery.subject || access.issuer !== recovery.issuer ||
        env.STAGING_GENERATED_ACCOUNTS !== "true" || env.STAGING_LEARNER_AUTH_ENABLED !== "true" ||
        env.STAGING_STUDENT_MOBILITY !== "true" || env.PUBLIC_SITE_ORIGIN !== origin ||
        new URL(req.url).origin !== origin || !secret || secret.length < 32) return c.body(null, 404);
    if (req.method === "GET" && action === "status") return c.json({ available: true });
    if (req.method !== "POST" || !["start-binding","confirm-binding","request","confirm"].includes(action))
      return c.body(null, 404);
    const cookies = req.headers.get("cookie");
    const ip = req.headers.get("cf-connecting-ip");
    const nonce = opaqueCookieToken(cookies, "__Host-certpath_signin_csrf");
    const token = req.headers.get("X-CSRF-Token");
    if (!ip || !validRequestOrigin(req, origin, true) || !nonce || !token || token.length > 64 ||
        !constantTimeEqual(token, await createCsrfToken(origin, await sessionDigest(nonce),
          new TextEncoder().encode(secret)))) return c.body(null, 403);
    const body = await readJsonBody(req);
    if (!body.ok || !body.value || typeof body.value !== "object" || Array.isArray(body.value))
      return c.body(null, 400);
    const input = body.value as Record<string, unknown>;
    const binding = action.endsWith("-binding");
    const session = sessionCookieName(cookies) === STAGING_SESSION_COOKIE
      ? sessionCookieToken(cookies) ?? undefined : undefined;
    if (binding && !session) return c.body(null, 403);
    const proof = { access, ip, session, csrfVerified: true };
    const service = pilotRecovery(env.DB, recovery, now);
    const purpose = binding ? "bind" : "rotate";
    if (action === "start-binding" || action === "request") {
      if (binding ? input.consent !== true || Object.keys(input).length !== 1 : Object.keys(input).length !== 0)
        return c.body(null, 400);
      const receipt = await service.start(proof, purpose);
      return c.json({ id: receipt.id }, 202);
    }
    if (Object.keys(input).length !== 2 || typeof input.id !== "string" ||
        input.id.length !== 36 || typeof input.code !== "string") return c.body(null, 400);
    const result = await service.confirm(proof, purpose, input.id, input.code);
    return result ? c.json(result) : c.body(null, 400);
  });

  application.get("/health", (context) => {
    const response = healthResponseSchema.parse({ status: "ok" });
    context.header("Cache-Control", "no-store");
    return context.json(response);
  });

  application.route(
    "/auth/cognito",
    createCognitoLearnerSandboxApi(fetcher),
  );
  application.route("/auth/learner", createStagingLearnerAuthApi(now, verifyStagingPassword, true));
  application.route("/auth/local", createLocalLearnerAuthApi(now, localTestMail));
  application.route(
    "/auth/staging",
    createStagingLearnerAuthApi(now, verifyStagingPassword),
  );
  application.route(
    "/auth/email-link",
    createLearnerEmailSignInApi(localTestMail, now),
  );
  application.route("/auth/google", createGoogleLearnerAuthApi(fetcher));
  application.route("/auth/session", createApplicationSessionApi(now));
  application.route("/admin/auth", createStaffAuthApi(now, staffVerifier));
  // Registered before the broader `/admin` router so the more specific prefix
  // wins regardless of Hono's fall-through.
  application.route("/admin/commerce", createAdminCommerceApi(now));
  application.route("/admin", adminLearnersApi);
  application.route("/admin/content", protectedContentApi);
  // Commerce sits outside the admin surface and answers 503 on its own when
  // `COMMERCE_ENABLED` is not "true" or no provider resolves.
  //
  // The webhook is mounted first and as its own app: it is the one commerce path
  // with no session and no CSRF, and the learner router's middleware must not be
  // able to grow a branch that decides which. A more specific prefix wins in
  // Hono's router, so `/commerce/webhooks/:provider` never reaches the learner
  // app's `*` middleware.
  application.route(
    "/commerce/webhooks",
    createCommerceWebhookApi(now, paymentProvider),
  );
  application.route("/commerce", createCommerceApi(now, paymentProvider));
  // The funnel endpoint is its own app: no session, no CSRF token, no admin
  // surface. Mounting it outside the learner and commerce routers is what keeps
  // "no session here" structural rather than a branch inside a middleware. It
  // answers 503 on its own when `PILOT_EVENTS_ENABLED` is not "true".
  application.route("/events", createPilotEventsApi(now));
  application.route("/practice", learnerPracticeApi);
  return application;
}

export const api = createApi();
export { stagingTesterGate } from "./security/staging-gate.ts";
export {
  adminTesterGate,
  isAdminSurfacePath,
} from "./security/admin-gate.ts";
export {
  readStaffPageSession,
  type StaffPageSession,
} from "./security/admin-access.ts";

export { studentMobility } from "./security/staging-gate.ts";
import { sessionCookieName, sessionCookieToken, sessionDigest, STAGING_SESSION_COOKIE } from "./security/http-session.ts";

export async function activeStudentPage(db: ApiBindings["DB"], cookie: string | null, trackActivity = false) {
  const token = sessionCookieToken(cookie);
  if (!token || sessionCookieName(cookie) !== STAGING_SESSION_COOKIE) return false;
  const row = await db.withSession("first-primary").prepare(
    `SELECT s.user_id FROM app_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_digest=? AND s.revoked_at IS NULL AND s.expires_at>?
       AND u.status='active' AND NOT EXISTS
       (SELECT 1 FROM staff_roles WHERE user_id=u.id AND active=1)`
  ).bind(await sessionDigest(token), Date.now()).first<{user_id:string}>();
  if (row && trackActivity) {
    await db.prepare("UPDATE learner_activity SET last_at=max(last_at,?) WHERE user_id=?")
      .bind(Date.now(),row.user_id).run();
  }
  return Boolean(row);
}

export { pruneRecoveryChallenges } from "./security/pilot-recovery.ts";

export { provisionFirstPilotOwner } from "./pilot-owner-provisioning.ts";


// A single write selects and rechecks eligible rows under the same D1 lock.
// The migration applies the cascade and rejects ineligible direct inserts.
export async function expireInactiveLearners(db: ApiBindings["DB"]) {
  await db.prepare(`INSERT INTO learner_expiry(user_id)
    SELECT user_id FROM expired_learners ORDER BY last_at,user_id LIMIT 5`).run();
}
