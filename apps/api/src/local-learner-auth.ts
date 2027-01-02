import { learnerNoticeVersion } from "@certpath/contracts";
import { recoveryMail, validMailbox } from "./security/recovery-mail.ts";
import {holdUntil} from "./security/student-hold.ts";
import { Hono, type Context } from "hono";
import {
  learnerEmailRequestSchema,
  learnerEmailVerificationRequestSchema,
  learnerPasswordResetRequestSchema,
  learnerRegistrationRequestSchema,
  learnerSignInRequestSchema,
  localLearnerAuthMessageResponseSchema,
  localLearnerAuthPreflightResponseSchema,
  localTestInboxResponseSchema,
} from "@certpath/contracts";
import { LocalTestMailAdapter } from "./local-test-mail.ts";
import {
  hashLearnerPassword,
  PasswordHashUnavailableError,
  verifyLearnerPassword,
} from "./security/password-hashing.ts";
import type { SecurityDatabase } from "./security/database.ts";
import {
  clearSessionCookie,
  constantTimeEqual,
  createCsrfToken,
  LEGACY_SESSION_COOKIE,
  opaqueCookieToken,
  sessionCookie,
  sessionCookieToken,
  sessionCookieName,
  sessionDigest,
  STAGING_SESSION_COOKIE,
  type SessionCookieName,
} from "./security/http-session.ts";
import {
  consumeLocalRateLimit,
  createOpaqueToken,
  isLocalOrigin,
  isSyntheticEmail,
  normalizeEmail,
  readJsonBody,
  validRequestOrigin,
} from "./security/local-learner-request.ts";
import {
  findActiveApplicationSession,
} from "./security/repository.ts";
import { isContactIdentityAbort } from "./security/learner-access.ts";
import { revokeOwnApplicationSession } from "./security/mutations.ts";
import {
  createLambdaPasswordVerifier,
  LambdaPasswordVerificationError,
  type LambdaPasswordVerifierBindings,
} from "./security/lambda-password-verifier.ts";
import { studentMobility, isStagingLocalTestOrigin } from "./security/staging-gate.ts";

const learnerOrigin = "https://app.certpath.uk";
// Both deployments share the original issuer and the same 25-account ceiling.
function learnerHost(origin?: string) {
  return origin===learnerOrigin || origin==="https://beta.certpath.uk";
}
export const learnerIssuer = learnerOrigin + "/auth/email";
type LocalAuthBindings = {
  publicLearner?: {
    recipient?: string;
    testRecipient?: string;
    noticesReady?:()=>Promise<boolean>;
    key:string; site:string; registration:boolean; recovery:boolean;
    mail:Parameters<typeof recoveryMail>[0];
    check:NonNullable<LocalAuthBindings["emailPilot"]>["check"];
    defer:(task:Promise<void>)=>void;
  };
  verifiedPilotAccess?: boolean;
  PILOT_EMAIL_MODE?: string;
  emailPilot?: {
    email:string; subject:string; key:string; site:string;
    mail:Parameters<typeof recoveryMail>[0];
    check:(token:string, ip:string)=>Promise<boolean|"provider"|"configuration"|"challenge"|"hostname"|"action">;
  };
  DB: SecurityDatabase;
  PUBLIC_SITE_ORIGIN?: string;
  CSRF_HMAC_SECRET?: string;
  LOCAL_LEARNER_AUTH_ENABLED?: string;
  LOCAL_TEST_MAIL_ENABLED?: string;
  LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET?: string;
  STAGING_LEARNER_AUTH_ENABLED?: string;
  STAGING_TESTER_IPS?: string;
  STAGING_AUTH_RATE_LIMIT_HMAC_SECRET?: string;
  STAGING_LEARNER_EMAIL?: string;
  STAGING_GENERATED_ACCOUNTS?: string;
  PILOT_REGISTRATION_LIMIT?: string;
  STAGING_LOCAL_TEST?: string;
  STAGING_LAMBDA_TEST_STUB?: LambdaPasswordVerifierBindings["STAGING_LAMBDA_TEST_STUB"];
  AWS_ACCESS_KEY_ID?: string;
  AWS_REGION?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_SESSION_TOKEN?: string;
  LAMBDA_FUNCTION_URL?: string;
};
type LocalAuthContext = Context<{ Bindings: LocalAuthBindings }>;
export type StagingPasswordVerifier = (
  password: string,
  encodedHash: string,
  bindings: LambdaPasswordVerifierBindings,
) => Promise<boolean>;


export const localPasswordIssuer = "https://local-password.certpath.invalid";
export const stagingPasswordIssuer = "https://staging-password.certpath.invalid";
export const stagingLearnerAuthOrigin =
  "https://learner-auth-staging.certpath.workers.dev";
const verificationLifetimeMs = 24 * 60 * 60 * 1000;
const passwordResetLifetimeMs = 30 * 60 * 1000;
const learnerSessionLifetimeMs = 8 * 60 * 60 * 1000;

const stagingSignInCsrfCookie = "__Host-certpath_signin_csrf";


const responseMessages = {
  accepted: "If the address is eligible, check the local test inbox.",
  verified: "Email verified. You can now sign in.",
  passwordReset: "Password updated. Sign in with the new password.",
  signedOut: "Signed out.",
} as const;


function responseMessage(message: string) {
  return localLearnerAuthMessageResponseSchema.parse({ message });
}

function jsonResponseError(
  context: LocalAuthContext,
  status: 400 | 401 | 403 | 409 | 413 | 415 | 429 | 503,
  code: string,
) {
  return context.json({ error: { code } }, status);
}


function localAuthIsConfigured(
  origin: string | undefined,
  enabled: string | undefined,
  mailEnabled: string | undefined,
  rateSecret: string | undefined,
  csrfSecret: string | undefined,
): origin is string {
  return (
    enabled === "true" &&
    mailEnabled === "true" &&
    Boolean(origin && isLocalOrigin(origin)) &&
    Boolean(rateSecret && new TextEncoder().encode(rateSecret).byteLength >= 32) &&
    Boolean(csrfSecret && new TextEncoder().encode(csrfSecret).byteLength >= 32)
  );
}

// Synthetic accounts only. A password is always 256 random bits generated
// here, never a human-selected password or an existing scrypt credential.
export function pilotRegistrationLimit(raw?: string): number | null {
  const value = raw ?? "25";
  return /^(?:0|[1-9][0-9]?|100)$/.test(value) ? Number(value) : null;
}

async function mailboxSubject(email:string, subject:string, key:Uint8Array) {
  return "email:" + await createCsrfToken("pilot-email-identity",JSON.stringify([email,subject]),key);
}

function publicAuth(env:LocalAuthBindings) {
  const cfg=env.publicLearner;
  return learnerHost(env.PUBLIC_SITE_ORIGIN) && env.PILOT_EMAIL_MODE==="public" &&
    env.STAGING_LEARNER_AUTH_ENABLED!=="true" && cfg && cfg.key.length>=32 &&
    cfg.key!==env.CSRF_HMAC_SECRET && (env.CSRF_HMAC_SECRET?.length??0)>=32 &&
    cfg.site && typeof cfg.check==="function" && typeof cfg.defer==="function" &&
    typeof cfg.mail?.send==="function" ? cfg : null;
}

function privateEmail(env: LocalAuthBindings) {
  const cfg = env.emailPilot;
  return env.PILOT_EMAIL_MODE === "private" && env.verifiedPilotAccess === true &&
    generatedAccounts(env) && stagingAuthIsConfigured(env) && cfg && cfg.key.length >= 32 &&
    cfg.subject && cfg.site && cfg.email === normalizeEmail(cfg.email) &&
    !cfg.email.endsWith("@example.test") ? cfg : null;
}

function generatedAccounts(env: LocalAuthBindings) {
  return env.STAGING_GENERATED_ACCOUNTS === "true" &&
    env.PUBLIC_SITE_ORIGIN === stagingLearnerAuthOrigin &&
    env.STAGING_LOCAL_TEST !== "true";
}

function stagingRateKey(env: LocalAuthBindings) {
  return (generatedAccounts(env) || publicAuth(env)) && env.CSRF_HMAC_SECRET
    ? "pilot-rate-v1:" + env.CSRF_HMAC_SECRET
    : env.STAGING_AUTH_RATE_LIMIT_HMAC_SECRET;
}

export async function pilotDigest(password: string) {
  const data = new TextEncoder().encode("certpath-pilot-v1:" + password);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return "$pilot-random-v1$" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function stagingAuthIsConfigured(bindings: LocalAuthBindings): boolean {
  if (publicAuth(bindings)) return true;
  const csrfSecret = bindings.CSRF_HMAC_SECRET;
  const rateSecret = stagingRateKey(bindings);
  const learnerEmail = normalizeEmail(bindings.STAGING_LEARNER_EMAIL ?? "");
  const testerIps = bindings.STAGING_TESTER_IPS
    ?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  const allowedOrigin =
    bindings.PUBLIC_SITE_ORIGIN === stagingLearnerAuthOrigin ||
    (bindings.STAGING_LOCAL_TEST === "true" &&
      isStagingLocalTestOrigin(bindings.PUBLIC_SITE_ORIGIN));
  const localStubConfigured =
    bindings.STAGING_LOCAL_TEST !== "true" ||
    Boolean(bindings.STAGING_LAMBDA_TEST_STUB);
  return (
    bindings.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    allowedOrigin &&
    learnerEmail.endsWith("@example.test") &&
    (studentMobility(bindings) || Boolean(testerIps?.length)) &&
    Boolean(rateSecret && new TextEncoder().encode(rateSecret).byteLength >= 32) &&
    Boolean(csrfSecret && new TextEncoder().encode(csrfSecret).byteLength >= 32) &&
    localStubConfigured &&
    (generatedAccounts(bindings) || Boolean(
      bindings.AWS_ACCESS_KEY_ID &&
        bindings.AWS_SECRET_ACCESS_KEY &&
        bindings.AWS_SESSION_TOKEN &&
        bindings.AWS_REGION === "eu-north-1" &&
        bindings.LAMBDA_FUNCTION_URL,
    ))
  );
}



async function pruneExpiredActionTokens(
  database: SecurityDatabase,
  timestamp: number,
): Promise<void> {
  await database
    .prepare(
      `DELETE FROM learner_auth_tokens
       WHERE expires_at <= ? OR consumed_at IS NOT NULL`,
    )
    .bind(timestamp)
    .run();
}

async function readValidatedBody<T>(
  context: LocalAuthContext,
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
): Promise<T | Response> {
  const body = await readJsonBody(context.req.raw);
  if (!body.ok) return jsonResponseError(context, body.status, "invalid_request");
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonResponseError(context, 400, "invalid_request");
  return parsed.data;
}

function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}


function signInCsrfCookie(value: string): string {
  return `${stagingSignInCsrfCookie}=${value}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Strict`;
}

function clearSignInCsrfCookie(): string {
  return `${stagingSignInCsrfCookie}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

function registerSignInRoute(
  router: Hono<{ Bindings: LocalAuthBindings }>,
  now: () => number,
  mode: "local" | "staging",
  stagingVerifier?: StagingPasswordVerifier,
): void {
  let dummyHash: Promise<string> | null = null;
  const isStaging = mode === "staging";

  router.post("/sign-in", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const rateSecret = isStaging
      ? stagingRateKey(context.env)
      : context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET;
    const configured = isStaging
      ? stagingAuthIsConfigured(context.env)
      : localAuthIsConfigured(
          origin,
          context.env.LOCAL_LEARNER_AUTH_ENABLED,
          context.env.LOCAL_TEST_MAIL_ENABLED,
          rateSecret,
          context.env.CSRF_HMAC_SECRET,
        );
    if (!configured || !origin || !rateSecret) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }

    if (isStaging) {
      const csrfSecret = context.env.CSRF_HMAC_SECRET;
      const cookieHeader = context.req.header("Cookie") ?? null;
      const nonce = opaqueCookieToken(cookieHeader, stagingSignInCsrfCookie);
      const supplied = context.req.header("X-CSRF-Token");
      if (!csrfSecret || !nonce || !supplied) {
        return jsonResponseError(context, 400, "invalid_csrf");
      }
      const expected = await createCsrfToken(
        origin,
        await sessionDigest(nonce),
        new TextEncoder().encode(csrfSecret),
      );
      if (!constantTimeEqual(supplied, expected)) {
        return jsonResponseError(context, 400, "invalid_csrf");
      }
    }

    const input = await readValidatedBody(context, learnerSignInRequestSchema);
    if (isResponse(input)) return input;
    const email = normalizeEmail(input.email);
    const live = isStaging && publicAuth(context.env);
    const generated = isStaging && (!!live || generatedAccounts(context.env));
    const mailbox = generated ? privateEmail(context.env) : null;
    if (live && ((live.recipient !== undefined && email !== live.recipient && email !== live.testRecipient) || isSyntheticEmail(email) || !context.req.header("CF-Connecting-IP")))
      return jsonResponseError(context,401,"invalid_credentials");
    const emailAccount = !!live || mailbox?.email === email;
    const lookupEmail = emailAccount ? email : generated
      ? /^pilot-[a-f0-9-]{36}@example[.]test$/.test(email) ? email : null
      : isStaging
      ? normalizeEmail(context.env.STAGING_LEARNER_EMAIL ?? "")
      : isSyntheticEmail(email)
        ? email
        : null;
    const timestamp = now();
    if (
      !(await consumeLocalRateLimit(
        context.env.DB,
        rateSecret,
        "sign_in",
        context.req.raw,
        emailAccount || isSyntheticEmail(email) ? email : null,
        timestamp,
      ))
    ) {
      return jsonResponseError(context, 429, "rate_limited");
    }

    const issuer = live ? learnerIssuer : isStaging ? stagingPasswordIssuer : localPasswordIssuer;
    const row = lookupEmail
      ? await context.env.DB
          .prepare(
            `SELECT c.user_id, c.subject, c.password_hash, c.updated_at,
                    c.email_verified_at, u.status,
                    EXISTS (
                      SELECT 1 FROM staff_roles
                      WHERE user_id = c.user_id AND active = 1
                    ) AS has_active_staff_role
             FROM learner_password_credentials AS c
             JOIN auth_identities AS identity
               ON identity.issuer = ?
              AND identity.subject = c.subject
              AND identity.user_id = c.user_id
             JOIN users AS u ON u.id = c.user_id
             WHERE c.email_normalized = ?`,
          )
          .bind(issuer, lookupEmail)
          .first<{
            user_id: string;
            subject: string;
            password_hash: string | null;
            updated_at: number;
            email_verified_at: number | null;
            status: "active" | "disabled";
            has_active_staff_role: number;
          }>()
      : null;

    if (isStaging && !generated && (!row?.password_hash || !stagingVerifier)) {
      return jsonResponseError(context, 503, "service_unavailable");
    }

    let passwordMatches = false;
    try {
      if (generated) {
        const digest = await pilotDigest(input.password);
        passwordMatches = constantTimeEqual(digest, row?.password_hash ?? "");
      } else if (isStaging) {
        passwordMatches = await stagingVerifier!(
          input.password,
          row!.password_hash!,
          context.env,
        );
      } else if (row?.password_hash) {
        passwordMatches = await verifyLearnerPassword(
          input.password,
          row.password_hash,
        );
      } else {
        dummyHash ??= hashLearnerPassword(crypto.randomUUID());
        passwordMatches = await verifyLearnerPassword(
          input.password,
          await dummyHash,
        );
      }
    } catch (error) {
      if (
        error instanceof PasswordHashUnavailableError ||
        error instanceof LambdaPasswordVerificationError
      ) {
        return jsonResponseError(context, 503, "service_unavailable");
      }
      throw error;
    }

    const accountMatches = !isStaging || (email === lookupEmail &&
      (live || !emailAccount || (mailbox && row?.subject === await mailboxSubject(email,mailbox.subject,new TextEncoder().encode(mailbox.key)))));
    if (
      !row ||
      !accountMatches ||
      row.password_hash === null ||
      !passwordMatches ||
      row.status !== "active" ||
      row.email_verified_at === null ||
      row.has_active_staff_role !== 0
    ) {
      return jsonResponseError(context, 401, "invalid_credentials");
    }

    const rawSessionToken = createOpaqueToken();
    const tokenDigest = await sessionDigest(rawSessionToken);
    const operationId = `sign-in:${crypto.randomUUID()}`;
    const expiry = timestamp + learnerSessionLifetimeMs;
    const results = await context.env.DB.batch([
      context.env.DB.prepare(
        `INSERT INTO app_sessions (
           token_digest, user_id, created_at, expires_at, revoked_at,
           revocation_operation_id, revoked_by_user_id, mfa_method,
           mfa_verified_at
         )
         SELECT ?, c.user_id, ?, ?, NULL, NULL, NULL, NULL, NULL
         FROM learner_password_credentials AS c
         JOIN users AS u ON u.id = c.user_id
         WHERE c.user_id = ?
           AND c.password_hash = ?
           AND c.updated_at = ?
           AND c.email_verified_at IS NOT NULL
           AND u.status = 'active' AND ${holdUntil("u.id")}<=?2
           AND EXISTS (
             SELECT 1 FROM auth_identities
             WHERE issuer = ? AND subject = c.subject AND user_id = c.user_id
           )
           AND NOT EXISTS (
             SELECT 1 FROM staff_roles
             WHERE user_id = c.user_id AND active = 1
           )
         RETURNING token_digest`,
      ).bind(
        tokenDigest,
        timestamp,
        expiry,
        row.user_id,
        row.password_hash,
        row.updated_at,
        issuer,
      ),
      context.env.DB.prepare(
        `INSERT INTO audit_events (
           operation_id, actor_user_id, actor_ref, action, subject_type,
           subject_id, certification_id, reason, occurred_at
         )
         SELECT ?, user_id, NULL, 'learner_signed_in', 'user',
                user_id, NULL, 'Learner signed in', ?
         FROM app_sessions
         WHERE token_digest = ?
         RETURNING operation_id`,
      ).bind(operationId, timestamp, tokenDigest),
    ]);
    // D1 counts activity trigger writes in meta.changes. RETURNING identifies
    // the exact session and audit record produced by these guarded inserts.
    if (results[0]?.results?.length !== 1 || results[1]?.results?.length !== 1 ||
        (results[0].results[0] as {token_digest:string}).token_digest !== tokenDigest ||
        (results[1].results[0] as {operation_id:string}).operation_id !== operationId) {
      return jsonResponseError(context, 401, "invalid_credentials");
    }
    context.header(
      "Set-Cookie",
      sessionCookie(
        rawSessionToken,
        8 * 60 * 60,
        isStaging || new URL(context.req.url).protocol === "https:",
        isStaging ? STAGING_SESSION_COOKIE : LEGACY_SESSION_COOKIE,
      ),
    );
    if (isStaging) {
      context.header("Set-Cookie", clearSignInCsrfCookie(), { append: true });
    }
    return context.json({ redirectTo: "/app/home" });
  });
}

function actionLink(origin: string, path: string, token: string): string {
  return `${origin}/${path}#token=${encodeURIComponent(token)}`;
}

export function createLocalLearnerAuthApi(
  now: () => number = Date.now,
  mail: LocalTestMailAdapter = new LocalTestMailAdapter(),
) {
  const router = new Hono<{ Bindings: LocalAuthBindings }>();

  router.use("*", async (context, next) => {
    context.header("Cache-Control", "no-store");
    context.header("Referrer-Policy", "no-referrer");
    context.header("X-Content-Type-Options", "nosniff");
    await next();
  });

  router.get("/preflight", (context) => {
    const enabled = localAuthIsConfigured(
      context.env.PUBLIC_SITE_ORIGIN,
      context.env.LOCAL_LEARNER_AUTH_ENABLED,
      context.env.LOCAL_TEST_MAIL_ENABLED,
      context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET,
      context.env.CSRF_HMAC_SECRET,
    );
    return context.json(
      localLearnerAuthPreflightResponseSchema.parse({
        signInEnabled: enabled,
        localMailboxEnabled: enabled,
      }),
    );
  });

  router.post("/register", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET;
    if (
      !localAuthIsConfigured(
        origin,
        context.env.LOCAL_LEARNER_AUTH_ENABLED,
        context.env.LOCAL_TEST_MAIL_ENABLED,
        secret,
        context.env.CSRF_HMAC_SECRET,
      ) ||
      !secret
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }
    const input = await readValidatedBody(
      context,
      learnerRegistrationRequestSchema,
    );
    if (isResponse(input)) return input;
    const email = normalizeEmail(input.email);
    if (!(email.includes("@") && isSyntheticEmail(email))) {
      return jsonResponseError(context, 400, "synthetic_email_required");
    }
    const timestamp = now();
    if (
      !(await consumeLocalRateLimit(
        context.env.DB,
        secret,
        "registration",
        context.req.raw,
        email,
        timestamp,
      ))
    ) {
      return jsonResponseError(context, 429, "rate_limited");
    }
    await pruneExpiredActionTokens(context.env.DB, timestamp);

    const userId = crypto.randomUUID();
    const subject = crypto.randomUUID();
    const token = createOpaqueToken();
    const tokenDigest = await sessionDigest(token);
    const operationId = `register:${crypto.randomUUID()}`;
    const expiry = timestamp + verificationLifetimeMs;
    let results: Array<{ meta: { changes: number } }>;
    try {
      results = await context.env.DB.batch([
        context.env.DB.prepare(
          `INSERT INTO users (id, status, created_at, updated_at)
           SELECT ?, 'active', ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM learner_password_credentials
             WHERE email_normalized = ?
           )
             AND NOT EXISTS (
               SELECT 1 FROM learner_email_sign_in_invites
               WHERE email_normalized = ?
             )
           RETURNING id`,
        ).bind(userId, timestamp, timestamp, email, email),
        context.env.DB.prepare(
          `INSERT INTO learner_password_credentials (
             user_id, email, email_normalized, subject, password_hash,
             email_verified_at, created_at, updated_at
           )
          SELECT ?, ?, ?, ?, NULL, NULL, ?, ?
           WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
             AND NOT EXISTS (
               SELECT 1 FROM learner_password_credentials
               WHERE email_normalized = ?
             )
             AND NOT EXISTS (
               SELECT 1 FROM learner_email_sign_in_invites
               WHERE email_normalized = ?
             )
           ON CONFLICT(email_normalized) DO NOTHING
           RETURNING user_id`,
        ).bind(
          userId,
          input.email.trim(),
          email,
          subject,
          timestamp,
          timestamp,
          userId,
          email,
          email,
        ),
        context.env.DB.prepare(
          `INSERT INTO learner_auth_tokens (
             token_digest, user_id, purpose, created_at, expires_at
           )
           SELECT ?, user_id, 'verify_email', ?, ?
           FROM learner_password_credentials
           WHERE user_id = ? AND email_verified_at IS NULL
           RETURNING user_id`,
        ).bind(tokenDigest, timestamp, expiry, userId),
        context.env.DB.prepare(
          `INSERT INTO audit_events (
             operation_id, actor_user_id, actor_ref, action, subject_type,
             subject_id, certification_id, reason, occurred_at
           )
           SELECT ?, NULL, 'learner-self-registration', 'learner_registered',
                  'user', user_id, NULL, 'Learner self-registration', ?
           FROM learner_password_credentials
           WHERE user_id = ?
           RETURNING operation_id`,
        ).bind(operationId, timestamp, userId),
      ]);
    } catch (error) {
      // An address that is already provisioned as a sign-in invite must be
      // indistinguishable from a fresh one: the storage trigger's residual abort
      // answers with the same accepted body, and writes nothing.
      if (isContactIdentityAbort(error)) {
        return context.json(responseMessage(responseMessages.accepted), 202);
      }
      throw error;
    }
    if (!results.every((result) => result.meta.changes === 1)) {
      if (results.every((result) => result.meta.changes === 0)) {
        return context.json(responseMessage(responseMessages.accepted), 202);
      }
      return jsonResponseError(context, 503, "registration_failed");
    }
    mail.send(
      email,
      "verify_email",
      actionLink(origin, "verify-email", token),
      timestamp,
    );
    return context.json(responseMessage(responseMessages.accepted), 202);
  });

  router.post("/verify-email", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET;
    if (
      !localAuthIsConfigured(
        origin,
        context.env.LOCAL_LEARNER_AUTH_ENABLED,
        context.env.LOCAL_TEST_MAIL_ENABLED,
        secret,
        context.env.CSRF_HMAC_SECRET,
      ) ||
      !secret
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }
    const input = await readValidatedBody(
      context,
      learnerEmailVerificationRequestSchema,
    );
    if (isResponse(input)) return input;
    const timestamp = now();
    if (
      !(await consumeLocalRateLimit(
        context.env.DB,
        secret,
        "verification",
        context.req.raw,
        null,
        timestamp,
      ))
    ) {
      return jsonResponseError(context, 429, "rate_limited");
    }
    let passwordHash: string;
    try {
      passwordHash = await hashLearnerPassword(input.password);
    } catch (error) {
      if (error instanceof PasswordHashUnavailableError) {
        return jsonResponseError(context, 503, "service_unavailable");
      }
      throw error;
    }
    const tokenDigest = await sessionDigest(input.token);
    const operationId = `verify:${crypto.randomUUID()}`;
    const results = await context.env.DB.batch([
      context.env.DB.prepare(
        `UPDATE learner_auth_tokens
         SET consumed_at = ?, consumed_operation_id = ?
         WHERE token_digest = ?
           AND purpose = 'verify_email'
           AND expires_at > ?
           AND consumed_at IS NULL
           AND EXISTS (
             SELECT 1 FROM learner_password_credentials
             WHERE user_id = learner_auth_tokens.user_id
               AND email_verified_at IS NULL
               AND password_hash IS NULL
           )
         RETURNING user_id`,
      ).bind(timestamp, operationId, tokenDigest, timestamp),
      context.env.DB.prepare(
        `INSERT INTO auth_identities (issuer, subject, user_id, created_at)
         SELECT ?, c.subject, c.user_id, ?
         FROM learner_password_credentials AS c
         JOIN learner_auth_tokens AS t ON t.user_id = c.user_id
         WHERE t.consumed_operation_id = ?
           AND t.purpose = 'verify_email'
           AND c.email_verified_at IS NULL
           AND c.password_hash IS NULL
         RETURNING user_id`,
      ).bind(localPasswordIssuer, timestamp, operationId),
      context.env.DB.prepare(
        `UPDATE learner_password_credentials
         SET password_hash = ?, email_verified_at = ?, updated_at = ?
         WHERE user_id = (
           SELECT user_id FROM learner_auth_tokens
           WHERE consumed_operation_id = ? AND purpose = 'verify_email'
         )
           AND email_verified_at IS NULL
           AND password_hash IS NULL
         RETURNING user_id`,
      ).bind(passwordHash, timestamp, timestamp, operationId),
      context.env.DB.prepare(
        `INSERT INTO audit_events (
           operation_id, actor_user_id, actor_ref, action, subject_type,
           subject_id, certification_id, reason, occurred_at
         )
         SELECT ?, user_id, NULL, 'learner_email_verified', 'user',
                user_id, NULL, 'Learner email verified', ?
         FROM learner_auth_tokens
         WHERE consumed_operation_id = ? AND purpose = 'verify_email'
           AND EXISTS (
             SELECT 1 FROM learner_password_credentials
             WHERE user_id = learner_auth_tokens.user_id
               AND email_verified_at = ?
           )
         RETURNING operation_id`,
      ).bind(operationId, timestamp, operationId, timestamp),
    ]);
    if (!results.every((result) => result.meta.changes === 1)) {
      return jsonResponseError(context, 400, "invalid_or_expired_link");
    }
    mail.discardToken(input.token);
    return context.json(responseMessage(responseMessages.verified));
  });

  router.post("/recover", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET;
    if (
      !localAuthIsConfigured(
        origin,
        context.env.LOCAL_LEARNER_AUTH_ENABLED,
        context.env.LOCAL_TEST_MAIL_ENABLED,
        secret,
        context.env.CSRF_HMAC_SECRET,
      ) ||
      !secret
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }
    const input = await readValidatedBody(context, learnerEmailRequestSchema);
    if (isResponse(input)) return input;
    const email = normalizeEmail(input.email);
    const timestamp = now();
    if (
      !(await consumeLocalRateLimit(
        context.env.DB,
        secret,
        "recovery",
        context.req.raw,
        isSyntheticEmail(email) ? email : null,
        timestamp,
      ))
    ) {
      return jsonResponseError(context, 429, "rate_limited");
    }
    await pruneExpiredActionTokens(context.env.DB, timestamp);
    if (isSyntheticEmail(email)) {
      const token = createOpaqueToken();
      const tokenDigest = await sessionDigest(token);
      const expiry = timestamp + passwordResetLifetimeMs;
      const result = await context.env.DB.prepare(
        `INSERT INTO learner_auth_tokens (
           token_digest, user_id, purpose, created_at, expires_at
         )
         SELECT ?, c.user_id, 'password_reset', ?, ?
         FROM learner_password_credentials AS c
         JOIN users AS u ON u.id = c.user_id
         JOIN auth_identities AS identity
           ON identity.user_id = c.user_id AND identity.subject = c.subject
          AND identity.issuer = ?
         WHERE c.email_normalized = ?
           AND c.email_verified_at IS NOT NULL
           AND u.status = 'active'
           AND NOT EXISTS (
             SELECT 1 FROM staff_roles
             WHERE user_id = c.user_id AND active = 1
           )
         RETURNING user_id`,
      )
        .bind(tokenDigest, timestamp, expiry, localPasswordIssuer, email)
        .all<{ user_id: string }>();
      if (result.results.length === 1) {
        mail.send(
          email,
          "password_reset",
          actionLink(origin, "reset-password", token),
          timestamp,
        );
      }
    }
    return context.json(responseMessage(responseMessages.accepted), 202);
  });

  router.post("/reset-password", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET;
    if (
      !localAuthIsConfigured(
        origin,
        context.env.LOCAL_LEARNER_AUTH_ENABLED,
        context.env.LOCAL_TEST_MAIL_ENABLED,
        secret,
        context.env.CSRF_HMAC_SECRET,
      ) ||
      !secret
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }
    const input = await readValidatedBody(
      context,
      learnerPasswordResetRequestSchema,
    );
    if (isResponse(input)) return input;
    const timestamp = now();
    if (
      !(await consumeLocalRateLimit(
        context.env.DB,
        secret,
        "password_reset",
        context.req.raw,
        null,
        timestamp,
      ))
    ) {
      return jsonResponseError(context, 429, "rate_limited");
    }
    const tokenDigest = await sessionDigest(input.token);
    const eligibleToken = await context.env.DB.prepare(
      `SELECT 1 AS eligible
       FROM learner_auth_tokens AS t
       JOIN learner_password_credentials AS c ON c.user_id = t.user_id
       JOIN users AS u ON u.id = c.user_id
       JOIN auth_identities AS identity
         ON identity.user_id = c.user_id AND identity.subject = c.subject
        AND identity.issuer = ?
       WHERE t.token_digest = ?
         AND t.purpose = 'password_reset'
         AND t.expires_at > ?
         AND t.consumed_at IS NULL
         AND c.email_verified_at IS NOT NULL
         AND u.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM staff_roles
           WHERE user_id = c.user_id AND active = 1
         )`,
    )
      .bind(localPasswordIssuer, tokenDigest, timestamp)
      .first<{ eligible: number }>();
    if (!eligibleToken) {
      return jsonResponseError(context, 400, "invalid_or_expired_link");
    }
    let passwordHash: string;
    try {
      passwordHash = await hashLearnerPassword(input.password);
    } catch (error) {
      if (error instanceof PasswordHashUnavailableError) {
        return jsonResponseError(context, 503, "service_unavailable");
      }
      throw error;
    }
    const operationId = `password-reset:${crypto.randomUUID()}`;
    const results = await context.env.DB.batch([
      context.env.DB.prepare(
        `UPDATE learner_auth_tokens
         SET consumed_at = ?, consumed_operation_id = ?
         WHERE token_digest = ?
           AND purpose = 'password_reset'
           AND expires_at > ?
           AND consumed_at IS NULL
           AND EXISTS (
             SELECT 1 FROM learner_password_credentials AS c
             JOIN users AS u ON u.id = c.user_id
             JOIN auth_identities AS identity
               ON identity.user_id = c.user_id AND identity.subject = c.subject
              AND identity.issuer = ?
             WHERE c.user_id = learner_auth_tokens.user_id
               AND u.status = 'active' AND c.email_verified_at IS NOT NULL
           )
           AND NOT EXISTS (
             SELECT 1 FROM staff_roles
             WHERE user_id = learner_auth_tokens.user_id AND active = 1
           )
         RETURNING user_id`,
      ).bind(timestamp, operationId, tokenDigest, timestamp, localPasswordIssuer),
      context.env.DB.prepare(
        `UPDATE learner_password_credentials
         SET password_hash = ?, updated_at = ?
         WHERE user_id = (
           SELECT user_id FROM learner_auth_tokens
           WHERE consumed_operation_id = ? AND purpose = 'password_reset'
         )
           AND email_verified_at IS NOT NULL
         RETURNING user_id`,
      ).bind(passwordHash, timestamp, operationId),
      context.env.DB.prepare(
        `UPDATE app_sessions
         SET revoked_at = ?,
             revocation_operation_id = 'password-reset:' || lower(hex(randomblob(16))),
             revoked_by_user_id = user_id
         WHERE user_id = (
           SELECT user_id FROM learner_auth_tokens
           WHERE consumed_operation_id = ? AND purpose = 'password_reset'
         )
           AND revoked_at IS NULL
         RETURNING token_digest`,
      ).bind(timestamp, operationId),
      context.env.DB.prepare(
        `INSERT INTO audit_events (
           operation_id, actor_user_id, actor_ref, action, subject_type,
           subject_id, certification_id, reason, occurred_at
         )
         SELECT ?, user_id, NULL, 'learner_password_reset', 'user',
                user_id, NULL, 'Learner password reset', ?
         FROM learner_auth_tokens
         WHERE consumed_operation_id = ? AND purpose = 'password_reset'
           AND EXISTS (
             SELECT 1 FROM learner_password_credentials
             WHERE user_id = learner_auth_tokens.user_id
               AND updated_at = ?
           )
         RETURNING operation_id`,
      ).bind(operationId, timestamp, operationId, timestamp),
      // Scope sibling invalidation to the reset token consumed by this batch.
      context.env.DB.prepare(
        `DELETE FROM learner_auth_tokens
         WHERE purpose = 'password_reset' AND consumed_at IS NULL
           AND user_id = (
             SELECT user_id FROM learner_auth_tokens
             WHERE consumed_operation_id = ? AND purpose = 'password_reset'
           )`,
      ).bind(operationId),
    ]);
    if (
      results[0]?.meta.changes !== 1 ||
      results[1]?.meta.changes !== 1 ||
      results[3]?.meta.changes !== 1
    ) {
      return jsonResponseError(context, 400, "invalid_or_expired_link");
    }
    mail.discardToken(input.token);
    return context.json(responseMessage(responseMessages.passwordReset));
  });

  registerSignInRoute(router, now, "local");

  router.get("/test-inbox", (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    if (
      !origin ||
      !localAuthIsConfigured(
        origin,
        context.env.LOCAL_LEARNER_AUTH_ENABLED,
        context.env.LOCAL_TEST_MAIL_ENABLED,
        context.env.LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET,
        context.env.CSRF_HMAC_SECRET,
      ) ||
      !validRequestOrigin(context.req.raw, origin, false)
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    const email = normalizeEmail(context.req.query("email") ?? "");
    if (!isSyntheticEmail(email)) {
      return jsonResponseError(context, 400, "synthetic_email_required");
    }
    return context.json(
      localTestInboxResponseSchema.parse({
        messages: mail.list(email, now()),
      }),
    );
  });

  return router;
}

export function createStagingLearnerAuthApi(
  now: () => number = Date.now,
  verifyPassword: StagingPasswordVerifier = createLambdaPasswordVerifier(),
  publicRoute = false,
) {
  const router = new Hono<{ Bindings: LocalAuthBindings }>();

  router.use("*", async (context, next) => {
    context.header("Cache-Control", "no-store");
    context.header("Referrer-Policy", "no-referrer");
    context.header("X-Content-Type-Options", "nosniff");
    if (publicRoute !== !!publicAuth(context.env) ||
        (!publicRoute && learnerHost(context.env.PUBLIC_SITE_ORIGIN)) ||
        (publicRoute && new URL(context.req.url).origin !== context.env.PUBLIC_SITE_ORIGIN)) return context.body(null,404);
    await next();
  });

  router.get("/preflight", (context) => {
    const enabled = stagingAuthIsConfigured(context.env);
    return context.json(
      localLearnerAuthPreflightResponseSchema.parse({
        signInEnabled: enabled,
        localMailboxEnabled: false,
      }),
    );
  });

  router.get("/csrf", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.CSRF_HMAC_SECRET;
    if (
      !stagingAuthIsConfigured(context.env) ||
      !origin ||
      !secret ||
      !validRequestOrigin(context.req.raw, origin, false)
    ) {
      return jsonResponseError(context, 503, "service_unavailable");
    }

    const nonce = createOpaqueToken();
    const csrfToken = await createCsrfToken(
      origin,
      await sessionDigest(nonce),
      new TextEncoder().encode(secret),
    );
    context.header("Set-Cookie", signInCsrfCookie(nonce));
    return context.json({ csrfToken });
  });

  async function issueAccount(context: LocalAuthContext, email: string, subject: string, timestamp: number) {
    const env = context.env;
    const id = crypto.randomUUID();
    const password = createOpaqueToken();
    // Count generated identities independently of coupon claims. The conditional
    // insert and all dependent writes share one D1 transaction.
    const live=publicAuth(env);
    const issuer=live ? learnerIssuer : stagingPasswordIssuer;
    const limit = live ? 25 : pilotRegistrationLimit(env.PILOT_REGISTRATION_LIMIT);
    if (limit === null)
      return jsonResponseError(context, 503, "service_unavailable");
    const created = await env.DB.batch([
      env.DB.prepare(`INSERT INTO users (id,status,created_at,updated_at)
        SELECT ?, 'active', ?, ? WHERE (
          SELECT COUNT(*) FROM auth_identities WHERE issuer=?
        ) < ? AND NOT EXISTS(SELECT 1 FROM learner_password_credentials WHERE email_normalized=?)`).bind(id, timestamp, timestamp, issuer, limit, email),
      env.DB.prepare(`INSERT INTO auth_identities (issuer,subject,user_id,created_at)
        SELECT ?,?,id,? FROM users WHERE id=?`)
        .bind(issuer, subject, timestamp, id),
      env.DB.prepare(`INSERT INTO learner_password_credentials
        (user_id,email,email_normalized,subject,password_hash,email_verified_at,created_at,updated_at)
        SELECT id,?,?,?,?,?,?,? FROM users WHERE id=?`).bind(email, email, subject, await pilotDigest(password),
          timestamp, timestamp, timestamp, id),
      env.DB.prepare(`INSERT INTO audit_events
        (operation_id,actor_user_id,actor_ref,action,subject_type,subject_id,certification_id,reason,occurred_at,details_json)
        SELECT ?,NULL,'learner-self-registration','learner_registered','user',id,NULL,?,?,?
        FROM users WHERE id=?`).bind(crypto.randomUUID(), live ? "Learner email registration v1" : "Private pilot registration", timestamp,
          live ? JSON.stringify({ acceptedTerms: learnerNoticeVersion }) : null, id),
    ]);
    if (created[0]?.meta.changes !== 1) return jsonResponseError(context, 409, "pilot_full");
    context.header("Set-Cookie", clearSignInCsrfCookie());
    return context.json({ email, password }, 201);
  }

  router.get("/email", c => {
    const live=publicAuth(c.env);
    if(live) return c.json({site:live.site,registration:live.registration,recovery:live.recovery});
    const cfg = privateEmail(c.env);
    return cfg ? c.json({site:cfg.site}) : c.body(null,404);
  });

  router.post("/email", async c => {
    const env = c.env, live=publicAuth(env), invited=privateEmail(env), req = c.req.raw;
    const cfg=live || invited;
    const origin = live ? env.PUBLIC_SITE_ORIGIN : stagingLearnerAuthOrigin;
    const secret = env.CSRF_HMAC_SECRET, rate = stagingRateKey(env);
    if (!cfg || !secret || !rate || new URL(req.url).origin !== origin) return c.body(null,404);
    const ip = req.headers.get("CF-Connecting-IP");
    const nonce = opaqueCookieToken(req.headers.get("cookie"), stagingSignInCsrfCookie);
    const csrf = req.headers.get("X-CSRF-Token");
    if (!ip || !nonce || !csrf || !validRequestOrigin(req,origin,true) ||
      !constantTimeEqual(csrf,await createCsrfToken(origin,await sessionDigest(nonce),new TextEncoder().encode(secret))))
      return c.json({reason:"session"},403);
    const body = await readJsonBody(req);
    if (!body.ok || !body.value || typeof body.value !== "object") return c.body(null,400);
    const input = body.value as Record<string,unknown>;
    const purpose = input.purpose;
    if ((purpose !== "register" && purpose !== "reset") || typeof input.email !== "string" ||
      (live && live.recipient !== undefined && normalizeEmail(input.email) !== live.recipient && normalizeEmail(input.email) !== live.testRecipient) ||
      (!live && normalizeEmail(input.email) !== invited?.email) || input.consent !== true) return c.json({reason:"invite"},403);
    if (live && !(purpose==="register"?live.registration:live.recovery)) return c.body(null,404);
    if (live && purpose === "register" && input.acceptedTerms !== learnerNoticeVersion) {
      return c.json({ reason: "terms" }, 400);
    }
    const time = now(), email = normalizeEmail(input.email), key = new TextEncoder().encode(cfg.key);
    if (live && (isSyntheticEmail(email) || !validMailbox(email))) return c.body(null,400);
    const subject = await mailboxSubject(email,live?learnerIssuer:invited!.subject,key);
    const row = await env.DB.prepare(`SELECT c.user_id,c.password_hash,c.subject FROM learner_password_credentials c
      JOIN users u ON u.id=c.user_id AND u.status='active'
      JOIN auth_identities a ON a.user_id=u.id AND a.subject=c.subject AND a.issuer=?
      WHERE c.email_normalized=? AND (?=1 OR c.subject=?) AND c.email_verified_at IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id) AND ${holdUntil("u.id")}<=?`)
      .bind(live?learnerIssuer:stagingPasswordIssuer,email,live?1:0,subject,time).first<{user_id:string;password_hash:string;subject:string}>();
    const proof = async (issued:number) => (await createCsrfToken("pilot-email-proof-v1",
      JSON.stringify([purpose,subject,nonce,issued,row?.password_hash ?? null]),key)).slice(3,27);
    const noticesReady=async()=>!live || purpose!=="register" || !!live.recipient ||
      (typeof live.noticesReady==="function" && await live.noticesReady().catch(()=>false));
    if (input.action === "start") {
      if (typeof input.challenge !== "string" || !input.challenge || input.challenge.length>2048)
        return c.json({reason:"challenge"},403);
      const verified=await cfg.check(input.challenge,ip).catch(()=>"provider" as const);
      if (verified!==true) return c.json({reason:verified||"challenge"},403);
      if (!await consumeLocalRateLimit(env.DB,rate,purpose==="register"?"registration":"recovery",req,email,time,!!live))
        return c.body(null,429);
      if (live) {
        if (!await noticesReady()) return c.json({reason:"notices"},503);
        const code=await proof(time);
        const mac=await createCsrfToken("public-code",code,key);
        await env.DB.batch([
          env.DB.prepare("DELETE FROM learner_email_challenges WHERE issued<=?").bind(time-600000),
          env.DB.prepare(`INSERT INTO learner_email_challenges(mailbox_mac,purpose,proof_mac,issued)
            VALUES(?,?,?,?) ON CONFLICT(mailbox_mac,purpose) DO UPDATE SET
            proof_mac=excluded.proof_mac,issued=excluded.issued,attempts=0`).bind(subject,purpose,mac,time)
        ]);
        // Return the same response regardless of account existence and mail outcome.
        if (purpose==="register" ? !row : !!row) live.defer((async()=>{
          const signing=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
          const mailbox=await recoveryMail(live.mail,email,signing,()=>{});
          await mailbox.accountCode(code,purpose==="register"?"bind":"rotate");
        })().catch(async()=>{
          // A delayed failure must never invalidate a newer request for this mailbox.
          console.warn("Learner verification delivery failed");
          await env.DB.prepare(`DELETE FROM learner_email_challenges
            WHERE mailbox_mac=? AND purpose=? AND issued=? AND proof_mac=?`)
            .bind(subject,purpose,time,mac).run();
        }));
        return c.json({issued:time});
      }
      if (purpose==="register" ? !row : !!row) {
        try {
          const signing = await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
          const mailbox = await recoveryMail(cfg.mail,email,signing,()=>{});
          await mailbox.accountCode(await proof(time),purpose==="register"?"bind":"rotate");
        } catch { return c.json({reason:"delivery"},503); }
      }
      return c.json({issued:time});
    }
    const issued = input.issued;
    if (live && input.action==="confirm") {
      if (!await consumeLocalRateLimit(env.DB,rate,"verification",req,null,time)) return c.body(null,429);
      if (typeof issued!=="number" || !Number.isSafeInteger(issued)) return c.body(null,403);
      const attempt=await env.DB.prepare(`UPDATE learner_email_challenges SET attempts=attempts+1
        WHERE mailbox_mac=? AND purpose=? AND issued=? AND attempts<5 AND issued>?
        RETURNING proof_mac`).bind(subject,purpose,issued,time-600000).first<{proof_mac:string}>();
      if (!attempt || typeof input.code!=="string" || input.code.length!==24 ||
          !constantTimeEqual(attempt.proof_mac,await createCsrfToken("public-code",input.code,key))) return c.body(null,403);
    }
    if (input.action !== "confirm" || typeof issued !== "number" || !Number.isSafeInteger(issued) ||
      issued>time || time-issued>=600000 || typeof input.code !== "string" || input.code.length!==24 ||
      !constantTimeEqual(input.code,await proof(issued))) return c.body(null,403);
    if (live) {
      if (!await noticesReady()) return c.json({reason:"notices"},503);
      const used=await env.DB.prepare("DELETE FROM learner_email_challenges WHERE mailbox_mac=? AND purpose=? AND issued=? AND proof_mac=?")
        .bind(subject,purpose,issued,await createCsrfToken("public-code",input.code,key)).run();
      if (used.meta.changes!==1) return c.body(null,403);
    }
    if (purpose==="register") return issueAccount(c,email,live?crypto.randomUUID():subject,time);
    if (!row) return c.body(null,403);
    const password=createOpaqueToken(), hash=await pilotDigest(password);
    const match="(SELECT user_id FROM learner_password_credentials WHERE user_id=? AND password_hash=?)";
    const [updated]=await env.DB.batch([
      env.DB.prepare(`UPDATE learner_password_credentials SET password_hash=?,updated_at=?
        WHERE user_id=? AND password_hash=? AND subject=? AND EXISTS(SELECT 1 FROM users u WHERE u.id=? AND u.status='active'
        AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id) AND ${holdUntil("u.id")}<=?) RETURNING user_id`)
        .bind(hash,time,row.user_id,row.password_hash,row.subject,row.user_id,time),
      env.DB.prepare(`UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=user_id,
        revocation_operation_id='password-reset:' || lower(hex(randomblob(16)))
        WHERE revoked_at IS NULL AND user_id=${match}`).bind(time,row.user_id,hash),
      env.DB.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,subject_type,subject_id,action,reason,details_json,occurred_at)
        SELECT ?,subject_id,'study_device',subject_id,'study_release','Password reset',
          json_set(details_json,'$.lease',NULL),? FROM audit_events
        WHERE rowid=(SELECT max(rowid) FROM audit_events WHERE subject_type='study_device' AND subject_id=${match})
        AND json_type(details_json,'$.lease')='object'`).bind(crypto.randomUUID(),time,row.user_id,hash),
      env.DB.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
        SELECT ?,id,'learner_password_reset','user',id,'Verified email reset',? FROM users WHERE id=${match}`)
        .bind(crypto.randomUUID(),time,row.user_id,hash),
    ]);
    if (updated?.results?.length!==1 || (updated.results[0] as {user_id:string}).user_id!==row.user_id) return c.body(null,403);
    c.header("Set-Cookie",clearSignInCsrfCookie());
    return c.json({email,password});
  });

  router.post("/register-pilot", async (context) => {
    if (publicRoute || context.env.PILOT_EMAIL_MODE === "private") return context.body(null,404);
    const env = context.env;
    const req = context.req.raw;
    const secret = env.CSRF_HMAC_SECRET;
    const rateKey = stagingRateKey(env);
    if (!generatedAccounts(env) || !stagingAuthIsConfigured(env) || !secret || !rateKey) {
      return jsonResponseError(context, 503, "service_unavailable");
    }
    if (!validRequestOrigin(req, stagingLearnerAuthOrigin, true)) {
      return jsonResponseError(context, 403, "invalid_origin");
    }
    const nonce = opaqueCookieToken(req.headers.get("cookie"), stagingSignInCsrfCookie);
    const token = req.headers.get("X-CSRF-Token");
    if (!nonce || !token || !constantTimeEqual(token, await createCsrfToken(
      stagingLearnerAuthOrigin, await sessionDigest(nonce), new TextEncoder().encode(secret),
    ))) return jsonResponseError(context, 400, "invalid_csrf");

    const timestamp = now();
    const email = "pilot-" + crypto.randomUUID() + "@example.test";
    if (!await consumeLocalRateLimit(env.DB, rateKey, "registration", req, email, timestamp)) {
      return jsonResponseError(context, 429, "rate_limited");
    }
    return issueAccount(context, email, crypto.randomUUID(), timestamp);
  });

  registerSignInRoute(router, now, "staging", verifyPassword);
  return router;
}

export function createApplicationSessionApi(now: () => number = Date.now) {
  const router = new Hono<{ Bindings: LocalAuthBindings }>();

  router.use("*", async (context, next) => {
    context.header("Cache-Control", "no-store");
    context.header("Referrer-Policy", "no-referrer");
    context.header("X-Content-Type-Options", "nosniff");
    await next();
  });

  router.get("/csrf", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.CSRF_HMAC_SECRET;
    if (!origin || !secret || new TextEncoder().encode(secret).byteLength < 32) {
      return context.json({ error: { code: "service_unavailable" } }, 503);
    }
    if (!validRequestOrigin(context.req.raw, origin, false)) {
      return context.json({ error: { code: "invalid_origin" } }, 403);
    }
    const rawToken = sessionCookieToken(context.req.header("Cookie") ?? null);
    if (!rawToken) {
      return context.json({ error: { code: "unauthenticated" } }, 401);
    }
    const tokenDigest = await sessionDigest(rawToken);
    const session = await findActiveApplicationSession(
      context.env.DB,
      tokenDigest,
      now(),
    );
    if (!session) {
      return context.json({ error: { code: "unauthenticated" } }, 401);
    }
    return context.json({
      csrfToken: await createCsrfToken(
        origin,
        tokenDigest,
        new TextEncoder().encode(secret),
      ),
    });
  });

  router.post("/logout", async (context) => {
    const origin = context.env.PUBLIC_SITE_ORIGIN;
    const secret = context.env.CSRF_HMAC_SECRET;
    const cookieHeader = context.req.header("Cookie") ?? null;
    const cookieName =
      sessionCookieName(cookieHeader) ??
      (context.env.STAGING_LEARNER_AUTH_ENABLED === "true"
        ? STAGING_SESSION_COOKIE
        : LEGACY_SESSION_COOKIE);
    const secure =
      context.env.STAGING_LEARNER_AUTH_ENABLED === "true" ||
      new URL(context.req.url).protocol === "https:";
    if (!origin || !secret || new TextEncoder().encode(secret).byteLength < 32) {
      return context.json({ error: { code: "service_unavailable" } }, 503);
    }
    const rawToken = sessionCookieToken(cookieHeader);
    if (!rawToken) {
      context.header(
        "Set-Cookie",
        clearSessionCookie(secure, cookieName),
      );
      return context.body(null, 204);
    }
    const tokenDigest = await sessionDigest(rawToken);
    const session = await findActiveApplicationSession(
      context.env.DB,
      tokenDigest,
      now(),
    );
    if (!session) {
      context.header(
        "Set-Cookie",
        clearSessionCookie(secure, cookieName),
      );
      return context.body(null, 204);
    }
    if (!validRequestOrigin(context.req.raw, origin, true)) {
      return context.json({ error: { code: "invalid_origin" } }, 400);
    }
    const supplied = context.req.header("X-CSRF-Token");
    const expected = await createCsrfToken(
      origin,
      tokenDigest,
      new TextEncoder().encode(secret),
    );
    if (!supplied || !constantTimeEqual(supplied, expected)) {
      return context.json({ error: { code: "invalid_csrf" } }, 400);
    }
    const revoked = await revokeOwnApplicationSession(
      context.env.DB,
      tokenDigest,
      now(),
      `logout:${crypto.randomUUID()}`,
    );
    if (
      !revoked &&
      (await findActiveApplicationSession(context.env.DB, tokenDigest, now()))
    ) {
      return context.json({ error: { code: "logout_failed" } }, 503);
    }
    context.header(
      "Set-Cookie",
      clearSessionCookie(secure, cookieName),
    );
    return context.body(null, 204);
  });

  return router;
}
