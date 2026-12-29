import { staffSession } from "./staff-session";
import { expireStaleCheckouts } from "@certpath/api/commerce/expire";
import { verifiedPilotMailbox, verifyStaffAccess, verifyPilotAccess, verifiedRecoveryIdentity } from "./pilot-access";
import { WorkerEntrypoint } from "cloudflare:workers";
import { isAdminSurfacePath, pruneRecoveryChallenges, api, stagingTesterGate, activeStudentPage, studentMobility } from "@certpath/api";
import app from "./app";
import { schedulePilotEventRetention } from "./pilot-events-retention-schedule";

type StagingEnv = Env & {
  STAGING_STAFF_ACCESS_AUD?: string;
  PILOT_EMAIL_MODE?: string;
  PILOT_EMAIL_RECIPIENT?: string;
  PILOT_EMAIL_SUBJECT?: string;
  PILOT_EMAIL_KEY?: string;
  PILOT_TURNSTILE_SITE?: string;
  PILOT_TURNSTILE_SECRET?: string;
  PILOT_MAIL?: {send(message:{from:string;to:string;subject:string;text:string}):Promise<{messageId:string}>};
  COMMERCE_ENABLED?: string;
  PAYMENT_PROVIDER?: string;
  STAGING_TESTER_IPS?: string;
  STAGING_LOCAL_TEST?: string;
  STAGING_LOCAL_TEST_PASSWORD?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SESSION_TOKEN?: string;
  PILOT_EVENTS_RETENTION_ENABLED?: string;
};

export class StagingLambdaVerifierStub extends WorkerEntrypoint<StagingEnv> {
  async fetch(request: Request): Promise<Response> {
    const authorization = request.headers.get("authorization");
    const sessionToken = request.headers.get("x-amz-security-token");
    if (
      this.env.STAGING_LOCAL_TEST !== "true" ||
      request.method !== "POST" ||
      new URL(request.url).pathname !== "/verify" ||
      !authorization?.startsWith(
        `AWS4-HMAC-SHA256 Credential=${this.env.AWS_ACCESS_KEY_ID}/`,
      ) ||
      !sessionToken ||
      sessionToken !== this.env.AWS_SESSION_TOKEN
    ) {
      return new Response(null, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return new Response(null, { status: 400 });
    }
    if (
      !body ||
      typeof body !== "object" ||
      !("operation" in body) ||
      body.operation !== "verify" ||
      !("password" in body) ||
      typeof body.password !== "string"
    ) {
      return new Response(null, { status: 400 });
    }
    await this.env.DB.prepare(
      "INSERT INTO staging_local_test_lambda_calls (called_at) VALUES (?)",
    )
      .bind(Date.now())
      .run();
    return Response.json({
      operation: "verify",
      verified: body.password === this.env.STAGING_LOCAL_TEST_PASSWORD,
    });
  }
}

const unavailablePaths = new Set([
  "/verify-email",
  "/recover-password",
  "/reset-password",
  "/local-inbox",
]);

export default {
  async fetch(request, env, ctx) {
    // Access authenticates the Worker invocation. Never trust identity headers
    // sent by a browser or persist this decision on the shared environment.
    const webhook = request.method === "POST" &&
      request.url === "https://learner-auth-staging.certpath.workers.dev/api/commerce/webhooks/stripe-test";
    const pathname = new URL(request.url).pathname;
    const staffAudience = env.STAGING_STAFF_ACCESS_AUD;
    const dedicated = isAdminSurfacePath(pathname) && staffAudience !== undefined;
    const verifiedStaffAccess = dedicated && await verifyStaffAccess(request, staffAudience);
    const scoped = {
      ...env, verifiedStaffAccess, verifiedPilotAccess: dedicated ? verifiedStaffAccess : !webhook && await verifyPilotAccess(request, ctx.access?.aud),
      ...(webhook ? { COMMERCE_ENABLED: "true", PAYMENT_PROVIDER: "stripe-test", STRIPE_TEST_KEY: undefined } : {}),
    };
    const rejected = stagingTesterGate(request, scoped);
    if (rejected) return rejected;
    if (studentMobility(env) &&
      (pathname === "/app" || pathname === "/app.data" || pathname.startsWith("/app/")) &&
      !await activeStudentPage(env.DB, request.headers.get("Cookie"))) {
      return new Response(null, { status: 302, headers: {
        Location: "/sign-in", "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      } });
    }
    if (
      unavailablePaths.has(pathname) ||
      pathname === "/api/auth/local" ||
      pathname.startsWith("/api/auth/local/") ||
      pathname === "/api/auth/cognito" ||
      pathname.startsWith("/api/auth/cognito/")
    ) {
      return new Response(null, {
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
        status: 404,
      });
    }
    if (webhook) return api.fetch(request, scoped, ctx);
    const emailMode = env.PILOT_EMAIL_MODE === "private";
    const identity = emailMode && scoped.verifiedPilotAccess && pathname.startsWith("/api/auth/staging/")
      ? await verifiedPilotMailbox(request) : null;
    const emailPilot = identity && identity.subject === env.PILOT_EMAIL_SUBJECT &&
      identity.email === env.PILOT_EMAIL_RECIPIENT && env.PILOT_EMAIL_KEY && env.PILOT_EMAIL_KEY.length >= 32 &&
      env.PILOT_TURNSTILE_SITE && env.PILOT_TURNSTILE_SECRET && env.PILOT_MAIL ? {
        email: identity.email, subject: identity.subject, key: env.PILOT_EMAIL_KEY,
        site: env.PILOT_TURNSTILE_SITE, mail: env.PILOT_MAIL,
        check: async (token:string, ip:string) => {
          const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            // The staging compatibility date rejects redirect "error" before sending.
            // Never forward proof or secret to a redirect target. Reject 3xx below.
            method:"POST", redirect:"manual", signal:AbortSignal.timeout(8000),
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({secret:env.PILOT_TURNSTILE_SECRET!,response:token,remoteip:ip}),
          });
          if (!response.ok) return "provider" as const;
          const result = await response.json() as {success?:boolean;hostname?:string;action?:string;"error-codes"?:string[]};
          if (result.success !== true) {
            if (result["error-codes"]?.includes("invalid-input-secret")) return "configuration" as const;
            return "challenge" as const;
          }
          if (result.hostname !== "learner-auth-staging.certpath.workers.dev") return "hostname" as const;
          if (result.action !== "pilot_email") return "action" as const;
          return true as const;
        },
      } : undefined;
    const studentEnv = {
      emailPilot,
      ...env, verifiedStaffAccess, verifiedPilotAccess: scoped.verifiedPilotAccess,
      recoveryIdentity: pathname.startsWith("/api/auth/staging/recovery/") && scoped.verifiedPilotAccess
        ? await verifiedRecoveryIdentity(request) : null,
    };
    if (isAdminSurfacePath(pathname) && new URL(request.url).origin === "https://learner-auth-staging.certpath.workers.dev") {
      // The adapter clones this incoming Worker request, preserving its CF metadata.
      return staffSession(request, async input => app.fetch(input as typeof request, studentEnv, ctx));
    }
    return app.fetch(request, studentEnv, ctx);
  },
  scheduled(_controller, env, ctx) {
    schedulePilotEventRetention(env, ctx);
    ctx.waitUntil(pruneRecoveryChallenges(env.DB, Date.now()));
    if (String(env.COMMERCE_ENABLED) === "true" && String(env.PAYMENT_PROVIDER) === "stripe-test") {
      ctx.waitUntil(expireStaleCheckouts(env.DB, Date.now()));
    }
  },
} satisfies ExportedHandler<StagingEnv>;
