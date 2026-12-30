import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApi } from "../src/index.ts";
import { localPasswordIssuer } from "../src/local-learner-auth.ts";
import type { SecurityDatabase } from "../src/security/database.ts";
import { hashLearnerPassword } from "../src/security/password-hashing.ts";
import { createTestSessionCredentials } from "./factories.ts";
import { createTestIdentity, grantTestRole } from "./factories.ts";

const database: SecurityDatabase = env.DB;
const origin = "https://localhost";
const csrfSecret = "local-worker-test-csrf-secret-with-enough-entropy";
const rateLimitSecret =
  "local-worker-test-rate-limit-secret-with-enough-entropy";
const testerIps = Array.from({ length: 40 }, (_, index) => `203.0.113.${index + 10}`);
const testerIp = testerIps[0]!;

const clock = Date.now();
const application = createApi(fetch, () => clock);

const bindings = {
  DB: database,
  PUBLIC_SITE_ORIGIN: origin,
  CSRF_HMAC_SECRET: csrfSecret,
  LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET: rateLimitSecret,
  LOCAL_LEARNER_AUTH_ENABLED: "false",
  LOCAL_TEST_MAIL_ENABLED: "false",
  STAFF_MFA_MAX_AGE_MS: "900000",
  STAFF_MFA_ALLOWED_METHODS: "totp",
  ADMIN_TESTER_IPS: testerIps.join(","),
  ADMIN_TESTER_ASSURANCE: "true",
};

function url(path: string): string {
  return `${origin}/api${path}`;
}

function uniqueEmail(label: string): string {
  return `${label}-${crypto.randomUUID()}@example.test`;
}

interface StaffActor {
  userId: string;
  cookie: string;
  token: string;
}

async function staffActor(role: "global_admin" | "manager"): Promise<StaffActor> {
  const identity = await createTestIdentity(database);
  await grantTestRole(database, identity.userId, role);
  const { rawToken } = await createTestSessionCredentials(
    database,
    identity.userId,
    {
      now: clock,
      expiresAt: clock + 6 * 60 * 60 * 1000,
      mfaMethod: "totp",
    },
  );
  const response = await application.fetch(
    new Request(url("/admin/csrf"), {
      headers: { Cookie: `certpath_session=${rawToken}`, "CF-Connecting-IP": testerIp },
    }),
    bindings,
  );
  expect(response.status).toBe(200);
  const token = ((await response.json()) as { csrfToken: string }).csrfToken;
  return { userId: identity.userId, cookie: rawToken, token };
}

interface RequestOptions {
  cookie?: string;
  token?: string;
  body?: unknown;
  origin?: string | null;
  databaseOverride?: SecurityDatabase;
  campaigns?: boolean;
  ip?: string;
}

async function adminRequest(
  method: "GET" | "POST",
  path: string,
  options: RequestOptions = {},
) {
  const headers: Record<string, string> = {
    Origin: options.origin === undefined ? origin : (options.origin ?? ""),
    "CF-Connecting-IP": options.ip ?? testerIp,
  };
  if (options.cookie) headers.Cookie = `certpath_session=${options.cookie}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers["X-CSRF-Token"] = options.token;
  if (options.origin === null) delete headers.Origin;
  return application.fetch(
    new Request(url(path), {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    { ...bindings, DB: options.databaseOverride ?? database,
      ...(options.campaigns ? { PILOT_CAMPAIGN_ADMIN: "true", PILOT_COUPONS_ENABLED: "true" } : {}) },
  );
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code ?? "";
}

async function auditRows(learnerId: string, action?: string): Promise<number> {
  const row = await database
    .prepare(
      `SELECT COUNT(*) AS count FROM audit_events
       WHERE subject_type = 'user' AND subject_id = ?
       ${action ? "AND action = ?" : ""}`,
    )
    .bind(...(action ? [learnerId, action] : [learnerId]))
    .first<{ count: number }>();
  return row?.count ?? 0;
}

async function learnerCount(): Promise<number> {
  const row = await database
    .prepare("SELECT COUNT(*) AS count FROM users")
    .first<{ count: number }>();
  return row?.count ?? 0;
}

async function credentialCount(learnerId?: string): Promise<number> {
  const row = learnerId
    ? await database
        .prepare(
          "SELECT COUNT(*) AS count FROM learner_password_credentials WHERE user_id = ?",
        )
        .bind(learnerId)
        .first<{ count: number }>()
    : await database
        .prepare("SELECT COUNT(*) AS count FROM learner_password_credentials")
        .first<{ count: number }>();
  return row?.count ?? 0;
}

async function createLearner(
  options: { status?: "active" | "disabled" } = {},
): Promise<string> {
  const userId = crypto.randomUUID();
  await database
    .prepare("INSERT INTO users (id, status, created_at, updated_at) VALUES (?, ?, ?, ?)")
    .bind(userId, options.status ?? "active", clock, clock)
    .run();
  return userId;
}

async function createLedger(
  options: {
    status?: "active" | "disabled";
    email?: string;
    verified?: boolean;
  } = {},
): Promise<{ userId: string; email: string }> {
  const userId = await createLearner({ status: options.status });
  const email = (options.email ?? uniqueEmail("learner")).toLowerCase();
  await database
    .prepare(
      `INSERT INTO learner_password_credentials (
         user_id, email, email_normalized, subject, password_hash,
         email_verified_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      userId,
      email,
      email,
      crypto.randomUUID(),
      options.verified ? "b".repeat(90) : null,
      options.verified ? clock : null,
      clock,
      clock,
    )
    .run();
  return { userId, email };
}

async function createInviteOnly(
  options: {
    status?: "active" | "disabled";
    email?: string;
    revokedAt?: number | null;
  } = {},
): Promise<{ userId: string; email: string }> {
  const userId = await createLearner({ status: options.status });
  const email = (options.email ?? uniqueEmail("invite")).toLowerCase();
  await database
    .prepare(
      `INSERT INTO learner_email_sign_in_invites (
         email_normalized, user_id, created_at, revoked_at
       ) VALUES (?, ?, ?, ?)`,
    )
    .bind(email, userId, clock, options.revokedAt ?? null)
    .run();
  return { userId, email };
}

const unknownLearnerId = "00000000-0000-0000-0000-000000000000";

/** A live single-use link token for an existing invite, as issued by `0011`. */
async function createSignInToken(
  userId: string,
  inviteEmail: string,
): Promise<string> {
  const tokenDigest = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  await database
    .prepare(
      `INSERT INTO learner_email_sign_in_tokens (
         token_digest, invite_email, user_id, created_at, expires_at,
         consumed_at, consumed_operation_id
       ) VALUES (?, ?, ?, ?, ?, NULL, NULL)`,
    )
    .bind(tokenDigest, inviteEmail, userId, clock, clock + 15 * 60 * 1000)
    .run();
  return tokenDigest;
}

async function inviteState(
  userId: string,
): Promise<{ email: string; revokedAt: number | null } | null> {
  const row = await database
    .prepare(
      `SELECT email_normalized, revoked_at FROM learner_email_sign_in_invites
       WHERE user_id = ?`,
    )
    .bind(userId)
    .first<{ email_normalized: string; revoked_at: number | null }>();
  return row
    ? { email: row.email_normalized, revokedAt: row.revoked_at }
    : null;
}

async function tokenState(tokenDigest: string): Promise<number | null> {
  const row = await database
    .prepare(
      "SELECT consumed_at FROM learner_email_sign_in_tokens WHERE token_digest = ?",
    )
    .bind(tokenDigest)
    .first<{ consumed_at: number | null }>();
  return row?.consumed_at ?? null;
}

/**
 * A learner who can actually sign in with a password through the local proof:
 * a real scrypt hash, a verified address, and the local identity the sign-in
 * route joins on.
 */
async function createPasswordLearner(
  password: string,
): Promise<{ userId: string; email: string }> {
  const userId = await createLearner();
  const email = uniqueEmail("signin").toLowerCase();
  const subject = crypto.randomUUID();
  await database
    .prepare(
      "INSERT INTO auth_identities (issuer, subject, user_id, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(localPasswordIssuer, subject, userId, clock)
    .run();
  await database
    .prepare(
      `INSERT INTO learner_password_credentials (
         user_id, email, email_normalized, subject, password_hash,
         email_verified_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      userId,
      email,
      email,
      subject,
      await hashLearnerPassword(password),
      clock,
      clock,
      clock,
    )
    .run();
  return { userId, email };
}

function signIn(email: string, password: string, ip: string) {
  return application.fetch(
    new Request(url("/auth/local/sign-in"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "CF-Connecting-IP": ip,
      },
      body: JSON.stringify({ email, password }),
    }),
    {
      ...bindings,
      LOCAL_LEARNER_AUTH_ENABLED: "true",
      LOCAL_TEST_MAIL_ENABLED: "true",
    },
  );
}

function learnerRoutes(learnerId: string) {
  return [
    { method: "GET" as const, path: "/admin/csrf" },
    { method: "GET" as const, path: "/admin/capabilities" },
    {
      method: "POST" as const,
      path: "/admin/learners/lookup",
      body: { email: "someone@example.test" },
    },
    { method: "GET" as const, path: `/admin/learners/${learnerId}` },
    {
      method: "POST" as const,
      path: `/admin/learners/${learnerId}/contact-reveal`,
      body: {},
    },
    {
      method: "POST" as const,
      path: `/admin/learners/${learnerId}/deactivate`,
      body: { reason: "Support request" },
    },
    {
      method: "POST" as const,
      path: `/admin/learners/${learnerId}/contact`,
      body: { email: "new@example.test", reason: "Support request" },
    },
    {
      method: "POST" as const,
      path: `/admin/learners/${learnerId}/password-reset`,
      body: {},
    },
    {
      method: "POST" as const,
      path: `/admin/learners/${learnerId}/resend-verification`,
      body: {},
    },
    { method: "GET" as const, path: `/admin/learners/${learnerId}/case` },
    { method: "POST" as const, path: `/admin/learners/${learnerId}/case`,body:{action:"revoke",reason:"Support review"} },
    { method: "GET" as const, path: `/admin/learners/${learnerId}/subscriptions` },
    { method: "GET" as const, path: `/admin/learners/${learnerId}/support-history` },
  ];
}

describe("admin learner support", () => {
  it("refuses anonymous and learner sessions on every route", async () => {
    const learner = await createLedger();
    const { rawToken: learnerCookie } = await createTestSessionCredentials(
      database,
      learner.userId,
      { now: clock, expiresAt: clock + 6 * 60 * 60 * 1000 },
    );

    for (const route of learnerRoutes(learner.userId)) {
      const anonymous = await adminRequest(route.method, route.path, {
        body: route.body,
        token: "placeholder",
      });
      expect([route.path, anonymous.status]).toEqual([route.path, 401]);

      const asLearner = await adminRequest(route.method, route.path, {
        body: route.body,
        cookie: learnerCookie,
        token: "placeholder",
      });
      expect([route.path, asLearner.status]).toEqual([route.path, 401]);
      expect(await errorCode(asLearner)).toBe("unauthenticated");
    }
  });

  it("reports the capability list of the signed-in role", async () => {
    const manager = await staffActor("manager");
    const managerResponse = await adminRequest("GET", "/admin/capabilities", {
      cookie: manager.cookie,
    });
    expect(managerResponse.status).toBe(200);
    const managerBody = (await managerResponse.json()) as {
      role: string;
      capabilities: string[];
    };
    expect(managerBody.role).toBe("manager");
    expect(managerBody.capabilities).toContain("learner.lookup");
    for (const denied of [
      "learner.deactivate",
      "commerce.read",
      "access.grant",
      "staff.manage",
      "security.manage",
      "audit.read",
    ]) {
      expect(managerBody.capabilities).not.toContain(denied);
    }

    const admin = await staffActor("global_admin");
    const adminResponse = await adminRequest("GET", "/admin/capabilities", {
      cookie: admin.cookie,
    });
    expect(adminResponse.status).toBe(200);
    const adminBody = (await adminResponse.json()) as {
      capabilities: string[];
    };
    expect(adminBody.capabilities).toContain("audit.read");
  });

  it("masks contact data and never returns the address for a lookup", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();

    const byEmail = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      body: { email: learner.email.toUpperCase() },
    });
    expect(byEmail.status).toBe(200);
    const byEmailBody = (await byEmail.json()) as {
      items: Array<{ userId: string; maskedContact: string; accountStatus: string }>;
    };
    expect(byEmailBody.items).toHaveLength(1);
    expect(byEmailBody.items[0]!.userId).toBe(learner.userId);
    expect(byEmailBody.items[0]!.maskedContact).toBe("l***@e***.test");
    expect(byEmailBody.items[0]!.accountStatus).toBe("active");
    expect(JSON.stringify(byEmailBody)).not.toContain(learner.email.toLowerCase());
    expect(JSON.stringify(byEmailBody)).not.toContain(
      learner.email.split("@")[0]!.toLowerCase(),
    );

    const byId = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      body: { userId: learner.userId },
    });
    expect(byId.status).toBe(200);
    expect(
      ((await byId.json()) as { items: Array<{ userId: string }> }).items[0]!.userId,
    ).toBe(learner.userId);

    const manager = await staffActor("manager");
    const asManager = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: manager.cookie,
      token: manager.token,
      body: { email: learner.email },
    });
    expect(asManager.status).toBe(200);
  });

  it("rejects ambiguous or malformed lookups without auditing", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();

    for (const body of [
      { email: learner.email, userId: learner.userId },
      {},
      { email: "not-an-address" },
      { email: `${"x".repeat(250)}@example.test` },
      { unknown: true },
    ]) {
      const response = await adminRequest("POST", "/admin/learners/lookup", {
        cookie: admin.cookie,
        token: admin.token,
        body,
      });
      expect([JSON.stringify(body), response.status]).toEqual([
        JSON.stringify(body),
        400,
      ]);
    }
    expect(await auditRows(learner.userId)).toBe(0);
  });

  it("refuses a lookup without CSRF or with a foreign origin and writes nothing", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();

    const noCsrf = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      body: { email: learner.email },
    });
    expect(noCsrf.status).toBe(400);
    expect(await errorCode(noCsrf)).toBe("invalid_csrf");

    const foreignOrigin = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      origin: "https://attacker.example",
      body: { email: learner.email },
    });
    expect(foreignOrigin.status).toBe(400);
    expect(await errorCode(foreignOrigin)).toBe("invalid_origin");
    expect(await auditRows(learner.userId)).toBe(0);
  });

  it("audits every view and returns an empty list without an audit row", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();

    const missing = await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      body: { email: uniqueEmail("nobody") },
    });
    expect(missing.status).toBe(200);
    expect(await missing.json()).toEqual({ items: [] });
    expect(await auditRows(learner.userId)).toBe(0);

    await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      body: { email: learner.email },
    });
    expect(await auditRows(learner.userId, "learner_record_viewed")).toBe(1);
    const record = await adminRequest("GET", `/admin/learners/${learner.userId}`, {
      cookie: admin.cookie,
    });
    expect(record.status).toBe(200);
    expect(await auditRows(learner.userId, "learner_record_viewed")).toBe(2);
  });

  it("returns 404 for a missing learner and for a staff subject", async () => {
    const admin = await staffActor("global_admin");
    const missing = await adminRequest("GET", `/admin/learners/${unknownLearnerId}`, {
      cookie: admin.cookie,
    });
    expect(missing.status).toBe(404);

    const staffSubject = await createLedger();
    await grantTestRole(database, staffSubject.userId, "manager");
    const asStaff = await adminRequest(
      "GET",
      `/admin/learners/${staffSubject.userId}`,
      { cookie: admin.cookie },
    );
    expect(asStaff.status).toBe(404);
    expect(await auditRows(staffSubject.userId)).toBe(0);
  }, 30_000);

  it("reveals the stored address exactly once and records field names only", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const revealed = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact-reveal`,
      { cookie: admin.cookie, token: admin.token, body: {} },
    );
    expect(revealed.status).toBe(200);
    const body = (await revealed.json()) as {
      email: string;
      contactKind: string;
      operationId: string;
    };
    expect(body.email).toBe(learner.email);
    expect(body.contactKind).toBe("password-credential");

    const row = await database
      .prepare(
        `SELECT details_json, reason, actor_user_id, subject_id
         FROM audit_events WHERE operation_id = ?`,
      )
      .bind(body.operationId)
      .first<{
        details_json: string;
        reason: string;
        actor_user_id: string;
        subject_id: string;
      }>();
    expect(JSON.parse(row!.details_json)).toEqual({ fields: ["email"] });
    expect(row?.subject_id).toBe(learner.userId);
    expect(row?.actor_user_id).toBe(admin.userId);

    const serialised = await database
      .prepare(
        `SELECT COALESCE(operation_id, '') || '|' || COALESCE(actor_ref, '') ||
                '|' || COALESCE(action, '') || '|' ||
                COALESCE(subject_type, '') || '|' || COALESCE(subject_id, '') ||
                '|' || COALESCE(reason, '') || '|' ||
                COALESCE(details_json, '') AS joined
         FROM audit_events WHERE subject_id = ?`,
      )
      .bind(learner.userId)
      .all<{ joined: string }>();
    for (const entry of serialised.results) {
      expect(entry.joined).not.toContain(learner.email.toLowerCase());
    }
  });

  it("reveals an invite address and refuses a reveal with no contact", async () => {
    const admin = await staffActor("global_admin");
    const invited = await createInviteOnly();
    const revealInvite = await adminRequest(
      "POST",
      `/admin/learners/${invited.userId}/contact-reveal`,
      { cookie: admin.cookie, token: admin.token, body: {} },
    );
    expect(revealInvite.status).toBe(200);
    const inviteBody = (await revealInvite.json()) as {
      email: string;
      contactKind: string;
    };
    expect(inviteBody.email).toBe(invited.email);
    expect(inviteBody.contactKind).toBe("sign-in-invite");

    const noContact = await createLearner();
    const revealNothing = await adminRequest(
      "POST",
      `/admin/learners/${noContact}/contact-reveal`,
      { cookie: admin.cookie, token: admin.token, body: {} },
    );
    expect(revealNothing.status).toBe(409);
    expect(await errorCode(revealNothing)).toBe("contact_not_available");
    expect(await auditRows(noContact)).toBe(0);
  });

  it("refuses a reveal for a staff subject and without CSRF or a matching origin", async () => {
    const admin = await staffActor("global_admin");
    const staffSubject = await createLedger();
    await grantTestRole(database, staffSubject.userId, "global_admin");
    const asStaff = await adminRequest(
      "POST",
      `/admin/learners/${staffSubject.userId}/contact-reveal`,
      { cookie: admin.cookie, token: admin.token, body: {} },
    );
    expect(asStaff.status).toBe(404);
    expect(await auditRows(staffSubject.userId)).toBe(0);

    const learner = await createLedger();
    const noCsrf = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact-reveal`,
      { cookie: admin.cookie, body: {} },
    );
    expect(noCsrf.status).toBe(400);
    expect(await errorCode(noCsrf)).toBe("invalid_csrf");

    const foreignOrigin = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact-reveal`,
      {
        cookie: admin.cookie,
        token: admin.token,
        origin: "https://attacker.example",
        body: {},
      },
    );
    expect(foreignOrigin.status).toBe(400);
    expect(await errorCode(foreignOrigin)).toBe("invalid_origin");
    expect(await auditRows(learner.userId)).toBe(0);
  });

  it("deactivates once, audits once, and refuses a second attempt", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const { rawToken: learnerCookie } = await createTestSessionCredentials(
      database,
      learner.userId,
      { now: clock, expiresAt: clock + 6 * 60 * 60 * 1000 },
    );
    expect(
      (
        await application.fetch(
          new Request(url("/practice/dashboard"), {
            headers: { Cookie: `certpath_session=${learnerCookie}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(200);

    const applied = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: "Learner asked to close the account" },
      },
    );
    expect(applied.status).toBe(200);
    const body = (await applied.json()) as {
      accountStatus: string;
      operationId: string;
    };
    expect(body.accountStatus).toBe("deactivated");

    const row = await database
      .prepare(
        "SELECT status, deactivation_operation_id FROM users WHERE id = ?",
      )
      .bind(learner.userId)
      .first<{ status: string; deactivation_operation_id: string }>();
    expect(row?.status).toBe("disabled");
    expect(row?.deactivation_operation_id).toBe(body.operationId);
    expect(await auditRows(learner.userId, "learner_deactivated")).toBe(1);

    const repeated = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: "Second attempt" },
      },
    );
    expect(repeated.status).toBe(409);
    expect(await errorCode(repeated)).toBe("already_deactivated");
    expect(await auditRows(learner.userId, "learner_deactivated")).toBe(1);

    expect(
      (
        await application.fetch(
          new Request(url("/practice/dashboard"), {
            headers: { Cookie: `certpath_session=${learnerCookie}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(401);

    const credentialsBefore = await credentialCount();
    const usersBefore = await learnerCount();
    const registered = await adminRequest("POST", "/auth/local/register", {
      body: { email: learner.email },
      origin,
    });
    // Local auth is off in this fixture, so re-registration cannot create a row.
    expect([202, 503]).toContain(registered.status);
    expect(await credentialCount()).toBe(credentialsBefore);
    expect(await learnerCount()).toBe(usersBefore);
  });

  it("refuses a deactivation of a staff subject and a reason containing an address", async () => {
    const admin = await staffActor("global_admin");
    const staffSubject = await createLedger();
    await grantTestRole(database, staffSubject.userId, "manager");
    const asStaff = await adminRequest(
      "POST",
      `/admin/learners/${staffSubject.userId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: "Support request" },
      },
    );
    expect(asStaff.status).toBe(404);
    expect(await auditRows(staffSubject.userId)).toBe(0);

    const learner = await createLedger();
    const withAddress = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: `Contact ${learner.email} for details` },
      },
    );
    expect(withAddress.status).toBe(400);
    expect(await auditRows(learner.userId)).toBe(0);
  });

  it("corrects a contact address and audits it once", async () => {
    const admin = await staffActor("manager");
    const learner = await createLedger();
    const replacement = uniqueEmail("corrected");

    const corrected = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Learner changed address" },
      },
    );
    expect(corrected.status).toBe(200);
    const body = (await corrected.json()) as {
      maskedContact: string;
      contactKind: string;
    };
    expect(body.contactKind).toBe("password-credential");
    expect(body.maskedContact).toBe("c***@e***.test");

    const stored = await database
      .prepare(
        "SELECT email_normalized FROM learner_password_credentials WHERE user_id = ?",
      )
      .bind(learner.userId)
      .first<{ email_normalized: string }>();
    expect(stored?.email_normalized).toBe(replacement.toLowerCase());
    expect(await auditRows(learner.userId, "learner_contact_corrected")).toBe(1);

    const unchanged = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Same address again" },
      },
    );
    expect(unchanged.status).toBe(409);
    expect(await errorCode(unchanged)).toBe("contact_unchanged");
    expect(await auditRows(learner.userId, "learner_contact_corrected")).toBe(1);
  });

  it("revokes the invite at the old address and its live tokens when a contact is corrected", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const oldAddress = learner.email;
    await database
      .prepare(
        `INSERT INTO learner_email_sign_in_invites (
           email_normalized, user_id, created_at, revoked_at
         ) VALUES (?, ?, ?, NULL)`,
      )
      .bind(oldAddress, learner.userId, clock)
      .run();
    const firstToken = await createSignInToken(learner.userId, oldAddress);
    const secondToken = await createSignInToken(learner.userId, oldAddress);

    const replacement = uniqueEmail("revoked-invite");
    const corrected = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Learner changed address" },
      },
    );
    expect(corrected.status).toBe(200);
    const { operationId } = (await corrected.json()) as { operationId: string };

    // The old address stays as a reserved (revoked) row so re-provisioning stays
    // idempotent, but it is no longer a live sign-in key and the links minted for
    // it are dead.
    const invite = await inviteState(learner.userId);
    expect(invite?.email).toBe(oldAddress);
    expect(invite?.revokedAt).not.toBeNull();
    expect(await tokenState(firstToken)).not.toBeNull();
    expect(await tokenState(secondToken)).not.toBeNull();

    const audit = await database
      .prepare("SELECT details_json FROM audit_events WHERE operation_id = ?")
      .bind(operationId)
      .first<{ details_json: string }>();
    expect(JSON.parse(audit!.details_json)).toEqual({
      fields: ["email"],
      // `learner_email_sign_in_invites.user_id` is unique, so a learner holds at
      // most one invite row and this count is 0 or 1.
      revokedInvites: 1,
    });
    expect(audit!.details_json).not.toContain(oldAddress);
    expect(audit!.details_json).not.toContain(replacement.toLowerCase());
  });

  it("leaves an invite the learner does not hold at the old address alone", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const bystander = await createInviteOnly();
    const bystanderToken = await createSignInToken(
      bystander.userId,
      bystander.email,
    );

    const corrected = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: {
          email: uniqueEmail("no-invite"),
          reason: "Learner changed address",
        },
      },
    );
    expect(corrected.status).toBe(200);
    const { operationId } = (await corrected.json()) as { operationId: string };

    expect(await inviteState(bystander.userId)).toEqual({
      email: bystander.email,
      revokedAt: null,
    });
    expect(await tokenState(bystanderToken)).toBeNull();
    const audit = await database
      .prepare("SELECT details_json FROM audit_events WHERE operation_id = ?")
      .bind(operationId)
      .first<{ details_json: string }>();
    expect(JSON.parse(audit!.details_json)).toEqual({
      fields: ["email"],
      revokedInvites: 0,
    });
  });

  it("refuses a correction onto another learner's invite address and leaves it live", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const holder = await createInviteOnly();
    const holderToken = await createSignInToken(holder.userId, holder.email);

    // The identity triggers make this address unrepresentable for a second
    // learner; the request must reject rather than silently succeed.
    const response = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: holder.email, reason: "Support request" },
      },
    );
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("contact_taken");

    expect(await inviteState(holder.userId)).toEqual({
      email: holder.email,
      revokedAt: null,
    });
    expect(await tokenState(holderToken)).toBeNull();
    const stored = await database
      .prepare(
        "SELECT email_normalized FROM learner_password_credentials WHERE user_id = ?",
      )
      .bind(learner.userId)
      .first<{ email_normalized: string }>();
    expect(stored?.email_normalized).toBe(learner.email);
    expect(await auditRows(learner.userId, "learner_contact_corrected")).toBe(0);
  });

  it("keeps password sign-in working only at the corrected address", async () => {
    const admin = await staffActor("global_admin");
    const password = `synthetic-${crypto.randomUUID()}-learner-password`;
    const learner = await createPasswordLearner(password);
    await database
      .prepare(
        `INSERT INTO learner_email_sign_in_invites (
           email_normalized, user_id, created_at, revoked_at
         ) VALUES (?, ?, ?, NULL)`,
      )
      .bind(learner.email, learner.userId, clock)
      .run();
    const minted = await createSignInToken(learner.userId, learner.email);
    expect(
      (await signIn(learner.email, password, "198.51.100.201")).status,
    ).toBe(200);

    const replacement = uniqueEmail("moved").toLowerCase();
    const corrected = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Learner changed address" },
      },
    );
    expect(corrected.status).toBe(200);
    expect((await inviteState(learner.userId))?.revokedAt).not.toBeNull();
    expect(await tokenState(minted)).not.toBeNull();

    expect(
      (await signIn(learner.email, password, "198.51.100.202")).status,
    ).toBe(401);
    expect((await signIn(replacement, password, "198.51.100.203")).status).toBe(
      200,
    );
  }, 60_000);

  it("separates a lost race from a missing learner on both mutations", async () => {
    const admin = await staffActor("global_admin");

    const missingDeactivation = await adminRequest(
      "POST",
      `/admin/learners/${unknownLearnerId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: "Support request" },
      },
    );
    expect(missingDeactivation.status).toBe(404);
    expect(await errorCode(missingDeactivation)).toBe("not_found");
    const missingCorrection = await adminRequest(
      "POST",
      `/admin/learners/${unknownLearnerId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: {
          email: uniqueEmail("missing"),
          reason: "Support request",
        },
      },
    );
    expect(missingCorrection.status).toBe(404);
    expect(await errorCode(missingCorrection)).toBe("not_found");

    // Losing a deactivation race: the account is disabled between the route's
    // pre-check and its batch, so the guarded update matches no row.
    const racer = await createLedger();
    const deactivationRace: SecurityDatabase = {
      prepare: (query) => database.prepare(query),
      withSession: (constraint) => database.withSession(constraint),
      batch: async (statements) => {
        await database
          .prepare(
            `UPDATE users SET status = 'disabled', deactivation_operation_id = ?
             WHERE id = ?`,
          )
          .bind("race-probe", racer.userId)
          .run();
        return database.batch(statements);
      },
    };
    const racedDeactivation = await adminRequest(
      "POST",
      `/admin/learners/${racer.userId}/deactivate`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { reason: "Support request" },
        databaseOverride: deactivationRace,
      },
    );
    expect(racedDeactivation.status).toBe(409);
    expect(await errorCode(racedDeactivation)).toBe("conflict");
    expect(await auditRows(racer.userId, "learner_deactivated")).toBe(0);

    // Losing a correction race: another writer already moved the address to the
    // requested value, so the guarded update matches no row and nothing is
    // revoked.
    const target = await createLedger();
    const replacement = uniqueEmail("raced").toLowerCase();
    const correctionRace: SecurityDatabase = {
      prepare: (query) => database.prepare(query),
      withSession: (constraint) => database.withSession(constraint),
      batch: async (statements) => {
        await database
          .prepare(
            `UPDATE learner_password_credentials
             SET email = ?, email_normalized = ?, updated_at = ?
             WHERE user_id = ?`,
          )
          .bind(replacement, replacement, clock, target.userId)
          .run();
        return database.batch(statements);
      },
    };
    const racedCorrection = await adminRequest(
      "POST",
      `/admin/learners/${target.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Support request" },
        databaseOverride: correctionRace,
      },
    );
    expect(racedCorrection.status).toBe(409);
    expect(await errorCode(racedCorrection)).toBe("conflict");
    expect(await auditRows(target.userId, "learner_contact_corrected")).toBe(0);
  });

  it("returns the same 409 for every contact collision and writes nothing", async () => {
    const admin = await staffActor("global_admin");
    const target = await createLedger();
    const bodies: Array<{ label: string; address: string }> = [];

    const inviteHolder = await createInviteOnly();
    bodies.push({ label: "invite holder", address: inviteHolder.email });
    const credentialHolder = await createLedger();
    bodies.push({ label: "credential holder", address: credentialHolder.email });
    const disabledHolder = await createLedger({ status: "disabled" });
    bodies.push({ label: "disabled holder", address: disabledHolder.email });
    const revokedInvite = await createInviteOnly({ revokedAt: clock });
    bodies.push({ label: "revoked invite", address: revokedInvite.email });

    const serialised: string[] = [];
    for (const candidate of bodies) {
      const response = await adminRequest(
        "POST",
        `/admin/learners/${target.userId}/contact`,
        {
          cookie: admin.cookie,
          token: admin.token,
          body: { email: candidate.address, reason: "Support request" },
        },
      );
      expect([candidate.label, response.status]).toEqual([candidate.label, 409]);
      const parsed = (await response.json()) as {
        error: { code: string; requestId: string };
      };
      expect(parsed.error.code).toBe("contact_taken");
      // Destructure the per-request id out of the whole parsed body and compare
      // everything that remains. Serialising only the fields this test chose to
      // read would pass even if the response carried a distinguishing field.
      const { requestId: _requestId, ...rest } = parsed.error;
      expect(rest).toEqual({ code: "contact_taken" });
      serialised.push(JSON.stringify(rest));
    }
    expect(new Set(serialised).size).toBe(1);
    expect(await auditRows(target.userId, "learner_contact_corrected")).toBe(0);
  });

  it("allows one learner's own address in both tables and still corrects it", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    await database
      .prepare(
        `INSERT INTO learner_email_sign_in_invites (
           email_normalized, user_id, created_at, revoked_at
         ) VALUES (?, ?, ?, NULL)`,
      )
      .bind(learner.email, learner.userId, clock)
      .run();

    const replacement = uniqueEmail("own-address");
    const corrected = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Learner changed address" },
      },
    );
    expect(corrected.status).toBe(200);
    expect(await auditRows(learner.userId, "learner_contact_corrected")).toBe(1);

    const invite = await database
      .prepare(
        "SELECT email_normalized FROM learner_email_sign_in_invites WHERE user_id = ?",
      )
      .bind(learner.userId)
      .first<{ email_normalized: string }>();
    expect(invite?.email_normalized).toBe(learner.email);
  });

  it("maps a storage rejection to 409 and any other D1 failure to 503", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();
    const replacement = uniqueEmail("storage-map");

    const identityAbort: SecurityDatabase = {
      prepare: (query) => database.prepare(query),
      withSession: (constraint) => database.withSession(constraint),
      batch: async () => {
        throw new Error(
          "D1_ERROR: a contact address may identify only one learner",
        );
      },
    };
    const mapped = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Support request" },
        databaseOverride: identityAbort,
      },
    );
    expect(mapped.status).toBe(409);
    expect(await errorCode(mapped)).toBe("contact_taken");

    const otherFailure: SecurityDatabase = {
      prepare: (query) => database.prepare(query),
      withSession: (constraint) => database.withSession(constraint),
      batch: async () => {
        throw new Error("D1_ERROR: database is locked");
      },
    };
    const unavailable = await adminRequest(
      "POST",
      `/admin/learners/${learner.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: replacement, reason: "Support request" },
        databaseOverride: otherFailure,
      },
    );
    expect(unavailable.status).toBe(503);
    expect(await errorCode(unavailable)).toBe("service_unavailable");
    expect(await auditRows(learner.userId, "learner_contact_corrected")).toBe(0);
  });

  it("refuses contact correction for an invite-only account", async () => {
    const admin = await staffActor("global_admin");
    const invited = await createInviteOnly();
    const response = await adminRequest(
      "POST",
      `/admin/learners/${invited.userId}/contact`,
      {
        cookie: admin.cookie,
        token: admin.token,
        body: { email: uniqueEmail("invite-only"), reason: "Support request" },
      },
    );
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("contact_not_correctable");
    expect(await auditRows(invited.userId)).toBe(0);
  });

  it("answers the email actions honestly: verified resend is already_verified", async () => {
    const admin = await staffActor("global_admin");
    const verified = await createLedger({ verified: true });
    const unverified = await createLedger();
    const tokensBefore = await database
      .prepare("SELECT COUNT(*) AS count FROM learner_auth_tokens")
      .first<{ count: number }>();

    const asPost = (learnerId: string, action: string) =>
      adminRequest("POST", `/admin/learners/${learnerId}/${action}`, {
        cookie: admin.cookie,
        token: admin.token,
        body: {},
      });

    // A reset has no pre-condition on verification: the transport gate decides.
    const reset = await asPost(verified.userId, "password-reset");
    expect(reset.status).toBe(409);
    expect(await errorCode(reset)).toBe("email_unavailable");

    // A verified account needs no verification mail, and that refusal is decided
    // before the transport gate, so it is reachable while email is off.
    const resendVerified = await asPost(verified.userId, "resend-verification");
    expect(resendVerified.status).toBe(409);
    expect(await errorCode(resendVerified)).toBe("already_verified");

    const resendUnverified = await asPost(
      unverified.userId,
      "resend-verification",
    );
    expect(resendUnverified.status).toBe(409);
    expect(await errorCode(resendUnverified)).toBe("email_unavailable");

    const tokensAfter = await database
      .prepare("SELECT COUNT(*) AS count FROM learner_auth_tokens")
      .first<{ count: number }>();
    expect(tokensAfter?.count).toBe(tokensBefore?.count);
    expect(await auditRows(verified.userId)).toBe(0);
    expect(await auditRows(unverified.userId)).toBe(0);
  });

  it("shows support history by role only and audits its own read", async () => {
    const admin = await staffActor("global_admin");
    const learner = await createLedger();

    await adminRequest("POST", "/admin/learners/lookup", {
      cookie: admin.cookie,
      token: admin.token,
      body: { email: learner.email },
    });
    await adminRequest("POST", `/admin/learners/${learner.userId}/contact-reveal`, {
      cookie: admin.cookie,
      token: admin.token,
      body: {},
    });

    const history = await adminRequest(
      "GET",
      `/admin/learners/${learner.userId}/support-history`,
      { cookie: admin.cookie },
    );
    expect(history.status).toBe(200);
    const body = (await history.json()) as {
      items: Array<{
        action: string;
        actor: string;
        occurredAt: number;
        operationId: string;
      }>;
      nextCursor: string | null;
    };
    expect(body.items.map((item) => item.action)).toEqual([
      "learner_contact_revealed",
      "learner_record_viewed",
    ]);
    for (const item of body.items) {
      expect(item.actor).toBe("global_admin");
    }
    const serialised = JSON.stringify(body);
    expect(serialised).not.toContain(admin.userId);
    expect(serialised).not.toContain(learner.email.toLowerCase());
    expect(await auditRows(learner.userId, "learner_support_history_viewed")).toBe(1);

    const second = await adminRequest(
      "GET",
      `/admin/learners/${learner.userId}/support-history`,
      { cookie: admin.cookie },
    );
    const secondBody = (await second.json()) as {
      items: Array<{ action: string }>;
    };
    expect(secondBody.items.map((item) => item.action)).toContain(
      "learner_support_history_viewed",
    );
  });

  it("never returns an address from any learner endpoint except the reveal", async () => {
    const admin = await staffActor("manager");
    const learner = await createLedger();
    const local = learner.email.split("@")[0]!.toLowerCase();

    const responses = [
      {
        response: await adminRequest("GET", `/admin/learners/${learner.userId}`, {
          cookie: admin.cookie,
        }),
        status: 200,
      },
      {
        response: await adminRequest("POST", "/admin/learners/lookup", {
          cookie: admin.cookie,
          token: admin.token,
          body: { email: learner.email },
        }),
        status: 200,
      },
      {
        response: await adminRequest(
          "GET",
          `/admin/learners/${learner.userId}/support-history`,
          { cookie: admin.cookie },
        ),
        status: 200,
      },
      {
        // Support access must never authorise terminal deactivation.
        response: await adminRequest(
          "POST",
          `/admin/learners/${learner.userId}/deactivate`,
          {
            cookie: admin.cookie,
            token: admin.token,
            body: { reason: "PII sweep" },
          },
        ),
        status: 403,
      },
      {
        response: await adminRequest(
          "POST",
          `/admin/learners/${learner.userId}/password-reset`,
          { cookie: admin.cookie, token: admin.token, body: {} },
        ),
        status: 409,
      },
    ];

    expect(await auditRows(learner.userId, "learner_deactivated")).toBe(0);
    for (const entry of responses) {
      const text = await entry.response.text();
      expect(entry.response.status).toBe(entry.status);
      expect(text).not.toContain(learner.email.toLowerCase());
      expect(text).not.toContain(local);
    }
  });

  it("keeps a registration of an invited address silent and account-free", async () => {
    const invited = await createInviteOnly();
    const usersBefore = await learnerCount();
    const localBindings = {
      ...bindings,
      LOCAL_LEARNER_AUTH_ENABLED: "true",
      LOCAL_TEST_MAIL_ENABLED: "true",
    };

    const registered = await application.fetch(
      new Request(url("/auth/local/register"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          "CF-Connecting-IP": testerIp,
        },
        body: JSON.stringify({ email: invited.email }),
      }),
      localBindings,
    );
    expect(registered.status).toBe(202);
    expect(await credentialCount(invited.userId)).toBe(0);
    expect(await learnerCount()).toBe(usersBefore);

    const inbox = await application.fetch(
      new Request(
        `${url("/auth/local/test-inbox")}?${new URLSearchParams({
          email: invited.email,
        })}`,
      ),
      localBindings,
    );
    expect(inbox.status).toBe(200);
    expect((await inbox.json()) as { messages: unknown[] }).toEqual({
      messages: [],
    });
  });
});

it("audits the masked student profile and distinguishes continuous, read-only, scheduled and trial periods", async () => {
  const { createContentScope } = await import("./content-fixtures.ts");
  const { grantTestLearnerAccess } = await import("./factories.ts");
  const learner = await createLedger(),
    manager = await staffActor("manager"),
    admin = await staffActor("global_admin");
  const path = "/admin/learners/" + learner.userId + "/subscriptions";
  const get = (suffix = "", cookie = manager.cookie) =>
    adminRequest("GET", path + suffix, { cookie });
  const exam = (await createContentScope(database)).certificationId;
  const other = (await createContentScope(database)).certificationId;
  const day = 86400000;
  for (const [start, end] of [
    [-2, 1],
    [1, 30],
    [32, 40],
  ] as const)
    await grantTestLearnerAccess(database, learner.userId, exam, {
      startsAt: clock + start * day,
      expiresAt: clock + end * day,
    });
  for (let i = 1; i <= 11; i++)
    await grantTestLearnerAccess(database, learner.userId, other, {
      startsAt: clock - (i + 1) * day,
      expiresAt: clock - i * day,
    });
  await database
    .prepare("INSERT INTO exam_trials VALUES(?,?,?,?,?)")
    .bind(
      learner.userId,
      other,
      clock - 10000,
      clock + day,
      '["private-question"]',
    )
    .run();
  const before = await auditRows(learner.userId);
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body =
    (await response.json()) as import("@certpath/contracts").StudentProfileData;
  expect(JSON.stringify(body)).not.toContain(learner.email);
  expect(JSON.stringify(body)).not.toContain("private-question");
  expect(body.exams.find((x) => x.id === exam)).toMatchObject({
    study: true,
    adaptive: false,
    plans: [
      { state: "active", end: clock + 30 * day, nextStart: clock + 32 * day },
    ],
  });
  expect(body.exams.find((x) => x.id === other)).toMatchObject({
    study: false,
    review: true,
    plans: [
      { state: "grace", graceEnd: clock + 14 * day },
      { plan: "trial", state: "active" },
    ],
  });
  expect(body.total).toBe(15);
  expect(body.history).toHaveLength(10);
  expect(await auditRows(learner.userId)).toBe(before + 1);
  const second = await get("?page=2&exam=" + other, admin.cookie);
  expect(await second.json()).toMatchObject({
    total: 12,
    history: [{ examId: other }, { examId: other }],
  });
  expect((await get("?page=0")).status).toBe(400);
  expect((await get("?page=1&page=2")).status).toBe(400);
});

it("does not count cancelled grants as current or read-only access", async () => {
  const { createContentScope } = await import("./content-fixtures.ts");
  const { grantTestLearnerAccess } = await import("./factories.ts");
  const learner = await createLedger();
  const admin = await staffActor("global_admin");
  const { certificationId } = await createContentScope(database);
  const grant = await grantTestLearnerAccess(database, learner.userId, certificationId);
  await database.prepare(
    "UPDATE learner_access_grants SET revoked_at=?,revocation_operation_id=?,revoked_by_user_id=? WHERE id=?",
  ).bind(Date.now(), crypto.randomUUID(), admin.userId, grant).run();
  const r = await adminRequest("GET", "/admin/learners/"+learner.userId+"/subscriptions", {cookie:admin.cookie});
  expect(await r.json()).toMatchObject({
    exams: [{study:false, review:false, adaptive:false, plans:[{state:"cancelled"}]}],
    history: [{cancelled:expect.any(Number)}],
  });
});

it("scopes learning progress to the selected learner and version without disclosing answer data", async () => {
  const { createContentScope } = await import("./content-fixtures.ts");
  const learner = await createLedger();
  const other = await createLedger();
  const admin = await staffActor("global_admin");
  const manager = await staffActor("manager");
  const path = "/admin/learners/"+learner.userId+"/subscriptions?progress=1";
  const read = (cookie=admin.cookie, suffix="") => adminRequest("GET",path+suffix,{cookie});
  expect((await read(manager.cookie)).status).toBe(403);
  const {certificationId,examVersionId} = await createContentScope(database);
  const now = Date.now();
  for (const owner of [learner,other]) {
    await database.prepare("INSERT INTO adaptive_runs(id,user_id,certification_id,exam_version_id,started,deadline,pool,answers,finished) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),owner.userId,certificationId,examVersionId,now-1000,now+5000,"[]",
        JSON.stringify([{revision:"private-revision",key:"private-answer",right:true}]),now).run();
  }
  const before = await auditRows(learner.userId);
  const response = await read(admin.cookie,"&version="+examVersionId);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({progress:{summary:{
    version:examVersionId,total:1,completed:1,correct:1,answered:1,assigned:10,
    readiness:null,attempts:[{kind:"Adaptive drill",score:null}],
  }}});
  expect(JSON.stringify(body)).not.toContain("private-");
  expect(await auditRows(learner.userId)).toBe(before+1);
  expect(await (await read(admin.cookie,"&version=unrelated")).json()).toMatchObject({progress:{summary:null}});
});

it("keeps payment history audited, masked, paginated and scoped to the order owner",async()=>{
  const {createContentScope}=await import("./content-fixtures.ts");
  const {certificationId}=await createContentScope(database);
  const stem=crypto.randomUUID();
  const owner=await createLedger({email:stem+"@example.test"});
  const alias=await createLedger({email:stem+"+old@example.test"});
  const admin=await staffActor("global_admin");
  const manager=await staffActor("manager");
  const path="/admin/learners/"+owner.userId+"/subscriptions?payments=1";
  const read=(suffix="",cookie=admin.cookie)=>adminRequest("GET",path+suffix,{cookie});
  expect((await read("",manager.cookie)).status).toBe(403);
  expect((await read("&progress=1")).status).toBe(400);
  expect((await read("&status=bogus")).status).toBe(400);
  for (let i=0;i<12;i++) {
    const order="chk_"+crypto.randomUUID();
    await database.prepare(`INSERT INTO commerce_checkouts
      (id,user_id,certification_id,sku,client_checkout_key,request_fingerprint,currency,total_minor,status,provider,provider_session_id,created_at,updated_at,expires_at)
      VALUES(?,?,?,'standard-3m',?,?,'USD',5900,'pending','stripe-test',?,?,?,?)`)
      .bind(order,i===11?alias.userId:owner.userId,certificationId,crypto.randomUUID(),i.toString(16).padStart(64,"a"),
        "private-session-"+order,clock+i,clock+i,clock+86400000).run();
    await database.prepare(`INSERT INTO commerce_checkout_lines
      (checkout_id,position,sku,label,amount_minor,grants_feature,grants_unit,grants_months,price_source)
      VALUES(?,0,'standard-3m','Standard',5900,'standard','calendar_months',3,'price-list')`).bind(order).run();
  }
  const before=await auditRows(owner.userId);
  const response=await read("&status=pending");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body=await response.json() as import("@certpath/contracts").StudentProfileData;
  expect(body.payments).toMatchObject({possibleDuplicate:true,total:11});
  expect(body.payments?.orders).toHaveLength(10);
  expect(body.payments?.orders[0]).toMatchObject({created:clock+10,event:"waiting",issues:[]});
  for (const value of [alias.userId,stem,"private-session-"]) expect(JSON.stringify(body)).not.toContain(value);
  expect(await auditRows(owner.userId)).toBe(before+1);
  expect(await (await read("&page=2")).json()).toMatchObject({payments:{orders:[{created:clock}]}});
  expect(await (await read("&status=failed")).json()).toMatchObject({payments:{total:0,orders:[]}});
});

it("restricts student cases, preserves note revisions and isolates learner sessions",async()=>{
  const learner=await createLedger(), other=await createLedger();
  const admin=await staffActor("global_admin"), manager=await staffActor("manager");
  for(const user of [learner,other]) await createTestSessionCredentials(database,user.userId,{now:clock,expiresAt:clock+3600000});
  const path="/admin/learners/"+learner.userId+"/case";
  const get=async(suffix="")=>{
    const response=await adminRequest("GET",path+suffix,{cookie:admin.cookie});
    expect(response.status).toBe(200);
    return await response.json() as import("@certpath/contracts").StudentCaseData;
  };
  const post=(body:object,actor=admin)=>adminRequest("POST",path,{cookie:actor.cookie,token:actor.token,body});
  const suspend={action:"suspend",days:7,reason:"Investigating account ownership"};
  expect((await adminRequest("GET",path,{cookie:manager.cookie})).status).toBe(403);
  expect((await post(suspend,manager)).status).toBe(403);
  expect((await adminRequest("POST",path,{cookie:admin.cookie,body:suspend})).status).toBe(400);
  expect((await get()).sessions).toBe(1);
  expect((await post(suspend)).status).toBe(200);
  const held=await get();
  expect(held.sessions).toBe(0);
  expect(held.hold!.until).toBeGreaterThan(clock);
  const {holdUntil}=await import("../src/security/student-hold.ts");
  const allowed=async(id:string,at:number)=>database.prepare("SELECT "+holdUntil("?1")+"<=?2 AS permitted").bind(id,at).first<{permitted:number}>();
  expect((await allowed(learner.userId,clock))?.permitted).toBe(0);
  expect((await allowed(learner.userId,held.hold!.until))?.permitted).toBe(1);
  expect((await allowed(other.userId,clock))?.permitted).toBe(1);
  expect((await post(suspend)).status).toBe(409);
  expect((await post({action:"resume",previous:held.hold!.key,reason:"Ownership confirmed"})).status).toBe(200);
  expect((await get()).hold).toBeNull();
  expect((await get()).sessions).toBe(0);
  const note={text:"Check order ownership",category:"billing",priority:"high",status:"open",followUp:"2027-01-12"};
  expect((await post({action:"note",previous:null,note:{...note,text:learner.email}})).status).toBe(400);
  expect((await post({action:"note",previous:null,note})).status).toBe(200);
  const pending=await get("?filter=outstanding");
  expect(pending.events).toHaveLength(1);
  expect(pending.events[0]).toMatchObject({actor:admin.userId,note,current:true});
  const update={action:"note",previous:pending.events[0]!.key,note:{...note,status:"resolved",followUp:null}};
  expect((await post(update)).status).toBe(200);
  expect((await post(update)).status).toBe(409);
  expect((await get("?filter=notes")).events).toHaveLength(2);
  expect((await get("?filter=outstanding")).events).toHaveLength(0);
  expect((await adminRequest("POST","/admin/learners/"+admin.userId+"/case",{cookie:admin.cookie,token:admin.token,body:suspend})).status).toBe(409);
});

it("blocks email link issue and redemption during a hold without recording a false sign-in",async()=>{
  const {issueEmailSignInToken,isEmailSignInTokenUsable,redeemEmailSignInToken}=await import("../src/security/email-sign-in-links.ts");
  const invited=await createInviteOnly();
  const admin=await staffActor("global_admin");
  const link=await issueEmailSignInToken(database,invited.email,clock);
  expect(link).not.toBeNull();
  const path="/admin/learners/"+invited.userId;
  const response=await adminRequest("POST",path+"/case",{cookie:admin.cookie,token:admin.token,
    body:{action:"suspend",days:1,reason:"Review duplicate account"}});
  expect(response.status).toBe(200);
  expect(await (await adminRequest("GET",path,{cookie:admin.cookie})).json()).toMatchObject({suspendedUntil:expect.any(Number)});
  const before=await auditRows(invited.userId);
  expect(await issueEmailSignInToken(database,invited.email,clock+1)).toBeNull();
  expect(await isEmailSignInTokenUsable(database,link!.token,clock+1)).toBe(false);
  expect(await redeemEmailSignInToken(database,link!.token,clock+1)).toBeNull();
  expect(await auditRows(invited.userId)).toBe(before);
});

it("audits operational alerts and excludes staff, private note text and superseded follow-ups",async()=>{
  const {createContentScope}=await import("./content-fixtures.ts");
  const {grantTestLearnerAccess}=await import("./factories.ts");
  const {certificationId}=await createContentScope(database);
  const key=crypto.randomUUID();
  const a=await createLedger({email:key+"@example.test"});
  const b=await createLedger({email:key+"+alias@example.test"});
  const admin=await staffActor("global_admin"), manager=await staffActor("manager");
  const path="/admin/commerce/alerts";
  const read=(actor=admin,body:object={days:30,page:1})=>adminRequest("POST",path,{cookie:actor.cookie,token:actor.token,body});
  expect((await read(manager)).status).toBe(403);
  expect((await read(admin,{days:30,page:0})).status).toBe(400);
  expect((await adminRequest("POST",path,{cookie:admin.cookie,body:{days:30,page:1}})).status).toBe(400);
  const day=86400000;
  const baseline=await (await read()).json() as import("@certpath/contracts").AlertReport;
  for(const [start,end] of [[-20,1],[1,12]] as const)
    await grantTestLearnerAccess(database,a.userId,certificationId,{startsAt:clock+start*day,expiresAt:clock+end*day});
  await grantTestLearnerAccess(database,b.userId,certificationId,{startsAt:clock-day,expiresAt:clock+day});
  for(const userId of [admin.userId,a.userId])for(let i=0;i<5;i++)
    await createTestSessionCredentials(database,userId,{now:clock-i,expiresAt:clock+day});
  const addNote=async(previous:string|null,status:string)=>adminRequest("POST","/admin/learners/"+a.userId+"/case",{
    cookie:admin.cookie,token:admin.token,body:{action:"note",previous,note:{
      text:"Private operator comment",category:"billing",priority:"urgent",status,followUp:"2020-01-01"
    }},
  });
  expect((await addNote(null,"open")).status).toBe(200);
  const response=await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const data=await response.json() as import("@certpath/contracts").AlertReport;
  expect(data.active).toBe(baseline.active+2);
  expect(data.subscriptions).toHaveLength(baseline.subscriptions.length+1);
  expect(data.subscriptions).toContainEqual(expect.objectContaining({feature:"standard",students:2,due:1}));
  expect(data.rows.some(x=>x.userId===admin.userId)).toBe(false);
  const ids=(kind:string)=>data.rows.filter(x=>x.kind===kind && [a.userId,b.userId].includes(x.userId)).map(x=>x.userId);
  expect(ids("expiry")).toEqual([b.userId]);
  expect(ids("inactive")).toEqual([a.userId]);
  expect(ids("sessions")).toEqual([a.userId]);
  expect(ids("duplicate").sort()).toEqual([a.userId,b.userId].sort());
  expect(ids("followUp")).toEqual([a.userId]);
  expect(JSON.stringify(data)).not.toContain(key);
  expect(JSON.stringify(data)).not.toContain("Private operator");
  const entry=await database.prepare("SELECT operation_id AS op FROM audit_events WHERE subject_id=? AND action='student_note'").bind(a.userId).first<{op:string}>();
  expect((await addNote(entry!.op,"resolved")).status).toBe(200);
  const after=await (await read(admin,{days:7,page:1,kind:"followUp"})).json() as import("@certpath/contracts").AlertReport;
  expect(after.rows.some(x=>x.userId===a.userId)).toBe(false);
  expect(after.rows.every(x=>x.kind==="followUp")).toBe(true);
  expect(await database.prepare("SELECT count(*) AS n FROM audit_events WHERE actor_user_id=? AND subject_id='Alerts'").bind(admin.userId).first()).toMatchObject({n:3});
});

it("pages only the selected student's support events and guards privileged audit writes", async () => {
  const { recordLearnerView } = await import("../src/security/learner-access.ts");
  const { sessionDigest } = await import("../src/security/http-session.ts");
  const manager = await staffActor("manager");
  const learner = await createLedger();
  const other = await createLedger();
  const read = (id: string, suffix: string) =>
    adminRequest("GET", "/admin/learners/" + id + suffix, { cookie: manager.cookie });
  const base = {
    actor: { userId: manager.userId, tokenDigest: await sessionDigest(manager.cookie) },
    policy: { maxAgeMs: 120000, allowedMethods: ["totp" as const] },
    learnerUserId: learner.userId, now: clock,
  };
  const key = crypto.randomUUID();
  const entry = (n: number) => ({ ...base, operationId: "api:subscriptions:" + key + n });
  expect(await recordLearnerView(database, { ...entry(3), requireGlobalAdmin: true })).toBe(false);
  for (const n of [1, 2]) expect(await recordLearnerView(database, entry(n))).toBe(true);
  const history = "/support-history?limit=1";
  const first = await read(learner.userId, history);
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({
    items: [{ operationId: entry(2).operationId }], nextCursor: entry(2).operationId,
  });
  const older = history + "&cursor=" + encodeURIComponent(entry(2).operationId);
  expect(await (await read(learner.userId, older)).json()).toMatchObject({
    items: [{ operationId: entry(1).operationId }], nextCursor: null,
  });
  expect((await read(other.userId, older)).status).toBe(400);
  for (const suffix of ["/subscriptions?payments=1", "/subscriptions?progress=1", "/case"]) {
    expect((await read(learner.userId, suffix)).status).toBe(403);
  }
});

it("limits pilot coupons across sessions and preserves the final place under contention", async () => {
  const admin = await staffActor("global_admin");
  const manager = await staffActor("manager");
  const exam = crypto.randomUUID();
  await database.prepare(`INSERT INTO certifications
    (id,slug,display_name,created_by_user_id,created_operation_id,created_at)
    VALUES (?,'cissp','Pilot exam',?,?,?)`).bind(exam,admin.userId,crypto.randomUUID(),clock).run();
  let code = "PILOT_TEST";
  const change = (action:string, revision:number, actor=admin) =>
    adminRequest("POST","/admin/promotions",{campaigns:true,cookie:actor.cookie,token:actor.token,body:{code,action,revision}});
  expect((await adminRequest("GET","/admin/promotions",{cookie:admin.cookie})).status).toBe(503);
  expect((await change("create",0,manager)).status).toBe(403);
  expect((await change("create",0)).status).toBe(200);
  const account = async () => {
    const id = await createLearner();
    const {rawToken,tokenDigest} = await createTestSessionCredentials(database,id,{now:clock,expiresAt:clock+3600000});
    return {id,rawToken,tokenDigest};
  };
  const learner = await account();
  const csrf = await adminRequest("GET","/practice/csrf",{cookie:learner.rawToken});
  const token = (await csrf.json() as {csrfToken:string}).csrfToken;
  const claim = (campaigns=true, csrfToken=token) => adminRequest("POST","/practice/coupon",{
    campaigns,cookie:learner.rawToken,token:csrfToken,body:{code:code.toLowerCase()},
  });
  expect((await claim(false)).status).toBe(404);
  expect((await claim(true,"bad")).status).toBe(400);
  expect((await change("pause",1)).status).toBe(200);
  expect((await claim()).status).toBe(409);
  expect((await change("resume",1)).status).toBe(409);
  expect((await change("resume",2)).status).toBe(200);
  expect((await claim()).status).toBe(200);
  expect((await claim()).status).toBe(409);
  const {redeem} = await import("../src/promotions.ts");
  for (let i=1;i<24;i++) {
    const member = await account();
    expect(await redeem(database,member.tokenDigest,code,Date.now(),true)).toBe(true);
  }
  const a = await account(), b = await account();
  const results = await Promise.all([a,b].map(member => redeem(database,member.tokenDigest,code,Date.now(),true)));
  expect(results.filter(Boolean)).toHaveLength(1);
  const expired = await change("expire",3);
  expect(await expired.json()).toMatchObject({campaigns:[{status:"expired",used:25}]});
  expect(await database.prepare("SELECT feature, expires_at-starts_at AS duration FROM learner_access_grants WHERE user_id=? AND revoked_at IS NULL")
    .bind(learner.id).first()).toEqual({feature:"standard",duration:30*86400000});
  code = "FOUNDING100";
  expect((await change("create",0)).status).toBe(200);
  expect((await change("expand",1)).status).toBe(409);
  const start = Date.now()-30*86400000;
  await database.prepare("UPDATE pilot_campaigns SET starts_at=?,ends_at=?,operation=? WHERE code=?")
    .bind(start,start+45*86400000,crypto.randomUUID(),code).run();
  const {canRedeemPilotCoupon,campaignReport}=await import("../src/promotions.ts");
  const fresh=await account(), cutoff=start+30*86400000;
  expect(await canRedeemPilotCoupon(database,fresh.tokenDigest,cutoff-1)).toBe(true);
  expect(await canRedeemPilotCoupon(database,fresh.tokenDigest,cutoff)).toBe(false);
  expect(await redeem(database,fresh.tokenDigest,code,cutoff,true)).toBe(false);
  expect((await campaignReport(database,cutoff,true)).campaigns).toContainEqual(
    expect.objectContaining({code,status:"expired",ends_at:cutoff,capacity:25,used:0}));
},30000);

it("rechecks MFA and session existence before returning operational alerts", async () => {
  const actor = await staffActor("global_admin");
  const read = () => adminRequest("POST", "/admin/commerce/alerts", {
    cookie: actor.cookie, token: actor.token, body: { days: 30, page: 1 },
  });
  expect((await read()).status).toBe(200);
  await database.prepare("UPDATE app_sessions SET created_at=?, mfa_verified_at=? WHERE user_id=?")
    .bind(clock-1000000, clock-999999, actor.userId).run();
  expect([401,403]).toContain((await read()).status);
  await database.prepare("DELETE FROM app_sessions WHERE user_id=?").bind(actor.userId).run();
  expect((await read()).status).toBe(401);
});

it("provisions only one separate staff owner with an unused MFA ticket",async()=>{
  const {provisionFirstPilotOwner}=await import("../src/pilot-owner-provisioning.ts");
  const {sha256Hex}=await import("../src/security/totp.ts");
  const learner=await createLearner();
  const email="owner@example.org";
  const owner=await provisionFirstPilotOwner(database,email,clock);
  expect(owner.id).not.toBe(learner);
  expect(owner.ticket).not.toBe(owner.password);
  expect(await database.prepare(`SELECT r.role,c.email_normalized,t.expires_at
    FROM staff_roles r JOIN staff_password_credentials c ON c.user_id=r.user_id
    JOIN staff_mfa_enrolment_tickets t ON t.user_id=r.user_id
    WHERE r.user_id=? AND t.ticket_digest=? AND t.consumed_at IS NULL AND t.revoked_at IS NULL`)
    .bind(owner.id,await sha256Hex(owner.ticket)).first()).toEqual({
      role:"global_admin",email_normalized:email,expires_at:clock+86400000});
  await expect(provisionFirstPilotOwner(database,"other@example.org",clock)).rejects.toThrow("already provisioned");
  expect(await database.prepare("SELECT count(*) n FROM users").first()).toEqual({n:2});
  expect(await database.prepare("SELECT count(*) n FROM audit_events WHERE action='staff_provisioned'").first()).toEqual({n:1});
});
