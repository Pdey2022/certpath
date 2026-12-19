import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApi } from "../src/index.ts";
import { addTerm } from "../src/calendar.ts";
import { isProOffered, proTerm } from "../src/pricing.ts";
import { readinessFormulaVersion } from "../src/readiness.ts";
import type { SecurityDatabase } from "../src/security/database.ts";
import { sessionDigest } from "../src/security/http-session.ts";
import { getLearnerDashboard } from "../src/security/learner-dashboard.ts";
import type { StaffMfaPolicy } from "../src/security/mfa.ts";
import {
  readProEnablement,
  readProEnablementDetail,
  recordProEnablement,
} from "../src/security/pro-enablement.ts";
import { createContentScope } from "./content-fixtures.ts";
import {
  createTestIdentity,
  createTestLearnerUser,
  createTestSessionCredentials,
  grantTestLearnerAccess,
  grantTestRole,
} from "./factories.ts";

// Pro enablement: the read, the act, the storage guarantees and the dashboard
// projection that reads it.

const database: SecurityDatabase = env.DB;
const origin = "https://localhost";
const csrfSecret = "local-worker-test-csrf-secret-with-enough-entropy";
const rateLimitSecret =
  "local-worker-test-rate-limit-secret-with-enough-entropy";
const testerIps = Array.from({ length: 40 }, (_, index) => `203.0.113.${index + 10}`);
const testerIp = testerIps[0]!;

const clock = Date.now();
// Storage allows one act per millisecond per certification, so a test that
// records two acts advances the injected clock between them.
let nowMs = clock;
const application = createApi(fetch, () => nowMs);

function tick(milliseconds = 1): void {
  nowMs += milliseconds;
}

const staffPolicy: StaffMfaPolicy = {
  maxAgeMs: 15 * 60 * 1000,
  allowedMethods: ["totp"],
};

const bindings = {
  DB: database,
  PUBLIC_SITE_ORIGIN: origin,
  CSRF_HMAC_SECRET: csrfSecret,
  LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET: rateLimitSecret,
  LOCAL_LEARNER_AUTH_ENABLED: "false",
  LOCAL_TEST_MAIL_ENABLED: "false",
  STAFF_MFA_MAX_AGE_MS: String(staffPolicy.maxAgeMs),
  STAFF_MFA_ALLOWED_METHODS: staffPolicy.allowedMethods.join(","),
  ADMIN_TESTER_IPS: testerIps.join(","),
  ADMIN_TESTER_ASSURANCE: "true",
};

interface StaffActor {
  userId: string;
  cookie: string;
  token: string;
}

async function staffActor(
  role: "global_admin" | "manager",
): Promise<StaffActor> {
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
    new Request(`${origin}/api/admin/csrf`, {
      headers: {
        Cookie: `certpath_session=${rawToken}`,
        "CF-Connecting-IP": testerIp,
      },
    }),
    bindings,
  );
  expect(response.status).toBe(200);
  const token = ((await response.json()) as { csrfToken: string }).csrfToken;
  return { userId: identity.userId, cookie: rawToken, token };
}

async function digestFor(actor: StaffActor): Promise<string> {
  return sessionDigest(actor.cookie);
}

async function act(
  actor: StaffActor,
  certificationId: string,
  enabled: boolean,
  now = clock,
) {
  return recordProEnablement(database, {
    actor: { tokenDigest: await digestFor(actor), userId: actor.userId },
    certificationId,
    mutation: {
      enabled,
      reason: enabled ? "enabled for the test" : "withdrawn for the test",
      operationId: `fixture-enablement:${crypto.randomUUID()}`,
      now,
    },
    policy: staffPolicy,
  });
}

async function proEnablementRequest(
  method: "GET" | "POST",
  certificationId: string,
  options: {
    actor?: StaffActor;
    body?: unknown;
    token?: string | null;
    origin?: string | null;
  } = {},
) {
  const headers: Record<string, string> = { "CF-Connecting-IP": testerIp };
  const requestOrigin = options.origin === undefined ? origin : options.origin;
  if (requestOrigin !== null) headers.Origin = requestOrigin;
  if (options.actor) headers.Cookie = `certpath_session=${options.actor.cookie}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const token =
    options.token === undefined ? options.actor?.token : options.token;
  if (token) headers["X-CSRF-Token"] = token;
  return application.fetch(
    new Request(
      `${origin}/api/admin/commerce/certifications/${certificationId}/pro-enablement`,
      {
        method,
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      },
    ),
    bindings,
  );
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code ?? "";
}

async function auditRowsFor(operationId: string) {
  const rows = await database
    .prepare(
      `SELECT action, actor_user_id, actor_ref, subject_type, subject_id,
              certification_id, details_json
       FROM audit_events WHERE operation_id = ?`,
    )
    .bind(operationId)
    .all<{
      action: string;
      actor_user_id: string | null;
      actor_ref: string | null;
      subject_type: string;
      subject_id: string;
      certification_id: string;
      details_json: string | null;
    }>();
  return rows.results;
}

async function actCount(certificationId: string): Promise<number> {
  const row = await database
    .prepare(
      "SELECT COUNT(*) AS count FROM certification_pro_enablement WHERE certification_id = ?",
    )
    .bind(certificationId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

describe("pro enablement authority", () => {
  it("refuses a manager on both routes", async () => {
    const scope = await createContentScope(database);
    const manager = await staffActor("manager");
    const read = await proEnablementRequest("GET", scope.certificationId, {
      actor: manager,
    });
    expect(read.status).toBe(403);
    expect(await errorCode(read)).toBe("insufficient_role");
    const write = await proEnablementRequest("POST", scope.certificationId, {
      actor: manager,
      body: { enabled: true, reason: "manager attempt" },
    });
    expect(write.status).toBe(403);
    expect(await errorCode(write)).toBe("insufficient_role");
    expect(await actCount(scope.certificationId)).toBe(0);
  });

  it("requires a session", async () => {
    const scope = await createContentScope(database);
    const response = await proEnablementRequest("GET", scope.certificationId);
    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe("unauthenticated");
  });

  it("requires the origin and the CSRF token on the write", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const noToken = await proEnablementRequest("POST", scope.certificationId, {
      actor: admin,
      body: { enabled: true, reason: "no csrf" },
      token: null,
    });
    expect(noToken.status).toBe(400);
    expect(await errorCode(noToken)).toBe("invalid_csrf");
    const wrongOrigin = await proEnablementRequest(
      "POST",
      scope.certificationId,
      {
        actor: admin,
        body: { enabled: true, reason: "wrong origin" },
        origin: "https://evil.example.test",
      },
    );
    expect(wrongOrigin.status).toBe(400);
    expect(await errorCode(wrongOrigin)).toBe("invalid_origin");
    expect(await actCount(scope.certificationId)).toBe(0);
  });
});

describe("pro enablement acts", () => {
  it("records an act, audits it exactly once and answers the operation id", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");

    const before = await proEnablementRequest("GET", scope.certificationId, {
      actor: admin,
    });
    expect(before.status).toBe(200);
    expect(await before.json()).toEqual({
      certificationId: scope.certificationId,
      enabled: false,
      effectiveAt: null,
      history: [],
    });

    const response = await proEnablementRequest("POST", scope.certificationId, {
      actor: admin,
      body: { enabled: true, reason: "Adaptive items are live for this exam" },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      certificationId: string;
      enabled: boolean;
      effectiveAt: number;
      operationId: string;
    };
    expect(body.enabled).toBe(true);
    expect(body.effectiveAt).toBe(clock);
    expect(body.operationId).toMatch(/^api:pro-enablement:/);

    const audit = await auditRowsFor(body.operationId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "certification_pro_enabled",
      actor_user_id: admin.userId,
      actor_ref: null,
      subject_type: "certification",
      subject_id: scope.certificationId,
      certification_id: scope.certificationId,
      details_json: null,
    });

    const after = await proEnablementRequest("GET", scope.certificationId, {
      actor: admin,
    });
    expect(await after.json()).toEqual({
      certificationId: scope.certificationId,
      enabled: true,
      effectiveAt: clock,
      history: [
        {
          enabled: true,
          effectiveAt: clock,
          operationId: body.operationId,
          reason: "Adaptive items are live for this exam",
        },
      ],
    });
  });

  it("refuses an act that would not change the state", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const first = await proEnablementRequest("POST", scope.certificationId, {
      actor: admin,
      body: { enabled: true, reason: "first act" },
    });
    expect(first.status).toBe(200);
    // A different millisecond on purpose: the refusal below must come from the
    // "state already holds" predicate, not from UNIQUE(certification_id,
    // effective_at) catching a same-millisecond collision.
    tick();
    const second = await proEnablementRequest("POST", scope.certificationId, {
      actor: admin,
      body: { enabled: true, reason: "same state again" },
    });
    expect(second.status).toBe(409);
    expect(await errorCode(second)).toBe("conflict");
    expect(await actCount(scope.certificationId)).toBe(1);
  });

  it("records a withdrawal as its own audited act", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const enabled = await proEnablementRequest("POST", scope.certificationId, {
      actor: admin,
      body: { enabled: true, reason: "enabled for the pilot" },
    });
    expect(enabled.status).toBe(200);
    const enabledBody = (await enabled.json()) as { effectiveAt: number };
    tick();
    const withdrawal = await proEnablementRequest(
      "POST",
      scope.certificationId,
      {
        actor: admin,
        body: { enabled: false, reason: "withdrawn after review" },
      },
    );
    expect(withdrawal.status).toBe(200);
    const withdrawalBody = (await withdrawal.json()) as {
      enabled: boolean;
      effectiveAt: number;
      operationId: string;
    };
    expect(withdrawalBody.effectiveAt).toBeGreaterThan(enabledBody.effectiveAt);
    expect(withdrawalBody.enabled).toBe(false);
    const audit = await auditRowsFor(withdrawalBody.operationId);
    expect(audit[0]?.action).toBe("certification_pro_disabled");
  });

  it("answers 404 for a certification that does not exist", async () => {
    const admin = await staffActor("global_admin");
    const read = await proEnablementRequest("GET", "no-such-exam", {
      actor: admin,
    });
    expect(read.status).toBe(404);
    expect(await errorCode(read)).toBe("certification_not_found");
    const write = await proEnablementRequest("POST", "no-such-exam", {
      actor: admin,
      body: { enabled: true, reason: "does not exist" },
    });
    expect(write.status).toBe(404);
    expect(await errorCode(write)).toBe("certification_not_found");
  });

  it("rejects a body without a usable reason", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    for (const body of [
      { enabled: true },
      { enabled: true, reason: "" },
      { enabled: true, reason: "x".repeat(201) },
      { enabled: "yes", reason: "a reason" },
    ]) {
      const response = await proEnablementRequest(
        "POST",
        scope.certificationId,
        { actor: admin, body },
      );
      expect(response.status).toBe(400);
      expect(await errorCode(response)).toBe("validation_error");
    }
    expect(await actCount(scope.certificationId)).toBe(0);
  });
});

describe("pro enablement statement guard", () => {
  it("refuses a write from a live session that is not a global admin", async () => {
    const scope = await createContentScope(database);
    // Bypass the route entirely: the guard in the statement is the second line
    // of defence, so it has to refuse on its own.
    const manager = await staffActor("manager");
    const applied = await recordProEnablement(database, {
      actor: { tokenDigest: await digestFor(manager), userId: manager.userId },
      certificationId: scope.certificationId,
      mutation: {
        enabled: true,
        reason: "manager through the module",
        operationId: `fixture-enablement:${crypto.randomUUID()}`,
        now: clock,
      },
      policy: staffPolicy,
    });
    expect(applied).toEqual({ ok: false, reason: "unauthorized" });
    expect(await actCount(scope.certificationId)).toBe(0);
  });

  it("refuses a write from a global admin whose MFA assurance is stale", async () => {
    const scope = await createContentScope(database);
    const identity = await createTestIdentity(database);
    await grantTestRole(database, identity.userId, "global_admin");
    const { rawToken } = await createTestSessionCredentials(
      database,
      identity.userId,
      {
        now: clock,
        expiresAt: clock + 6 * 60 * 60 * 1000,
        mfaMethod: "totp",
      },
    );
    const applied = await recordProEnablement(database, {
      actor: {
        tokenDigest: await sessionDigest(rawToken),
        userId: identity.userId,
      },
      certificationId: scope.certificationId,
      mutation: {
        enabled: true,
        reason: "stale assurance",
        operationId: `fixture-enablement:${crypto.randomUUID()}`,
        // One millisecond past the assurance window.
        now: clock + staffPolicy.maxAgeMs + 1,
      },
      policy: staffPolicy,
    });
    expect(applied).toEqual({ ok: false, reason: "unauthorized" });
    expect(await actCount(scope.certificationId)).toBe(0);
  });
});

describe("pro enablement storage guarantees", () => {
  it("refuses an edit or a delete of a recorded act", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const applied = await act(admin, scope.certificationId, true);
    expect(applied.ok).toBe(true);
    await expect(
      database
        .prepare(
          "UPDATE certification_pro_enablement SET enabled = 0 WHERE certification_id = ?",
        )
        .bind(scope.certificationId)
        .run(),
    ).rejects.toThrow(/append-only/);
    await expect(
      database
        .prepare(
          "DELETE FROM certification_pro_enablement WHERE certification_id = ?",
        )
        .bind(scope.certificationId)
        .run(),
    ).rejects.toThrow(/cannot be deleted/);
  });

  it("allows one act per millisecond per certification", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const insert = (operationId: string) =>
      database
        .prepare(
          `INSERT INTO certification_pro_enablement (
             id, certification_id, enabled, effective_at,
             changed_by_user_id, operation_id, reason
           ) VALUES (?, ?, 1, ?, ?, ?, 'same millisecond')`,
        )
        .bind(
          crypto.randomUUID(),
          scope.certificationId,
          clock,
          admin.userId,
          operationId,
        )
        .run();
    await insert(`fixture-enablement:${crypto.randomUUID()}`);
    await expect(
      insert(`fixture-enablement:${crypto.randomUUID()}`),
    ).rejects.toThrow(/UNIQUE constraint failed/);
  });

  it("bounds the reason at 200 characters in the module and in storage", async () => {
    // One bound everywhere: the HTTP request schema, this module and the CHECK in
    // 0017. 200 is what a caller can hit; 201 is refused by all three.
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    const actor = {
      tokenDigest: await digestFor(admin),
      userId: admin.userId,
    };
    const write = (reason: string) =>
      recordProEnablement(database, {
        actor,
        certificationId: scope.certificationId,
        mutation: {
          enabled: true,
          reason,
          operationId: `fixture-enablement:${crypto.randomUUID()}`,
          now: clock,
        },
        policy: staffPolicy,
      });

    expect((await write("x".repeat(200))).ok).toBe(true);
    expect(await write("x".repeat(201))).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(await actCount(scope.certificationId)).toBe(1);

    // The route is not the only way in: the table refuses the same value.
    await expect(
      database
        .prepare(
          `INSERT INTO certification_pro_enablement (
             id, certification_id, enabled, effective_at,
             changed_by_user_id, operation_id, reason
           ) VALUES (?, ?, 1, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          scope.certificationId,
          clock + 1,
          admin.userId,
          `fixture-enablement:${crypto.randomUUID()}`,
          "x".repeat(201),
        )
        .run(),
    ).rejects.toThrow(/CHECK constraint failed/);
  });

  it("leaves certifications immutable", async () => {
    const scope = await createContentScope(database);
    await expect(
      database
        .prepare(
          "UPDATE certifications SET display_name = 'renamed' WHERE id = ?",
        )
        .bind(scope.certificationId)
        .run(),
    ).rejects.toThrow();
  });
});

describe("pro enablement reads", () => {
  it("returns the current state of several certifications in one query", async () => {
    const first = await createContentScope(database);
    const second = await createContentScope(database);
    const admin = await staffActor("global_admin");
    for (const certificationId of [
      first.certificationId,
      second.certificationId,
    ]) {
      expect((await act(admin, certificationId, true)).ok).toBe(true);
    }
    const current = await readProEnablement(database, [
      first.certificationId,
      second.certificationId,
    ]);
    expect(current.get(first.certificationId)).toEqual({
      enabled: true,
      effectiveAt: clock,
    });
    expect(current.get(second.certificationId)).toEqual({
      enabled: true,
      effectiveAt: clock,
    });
    expect(current.size).toBe(2);
    expect(await readProEnablement(database, [])).toEqual(new Map());
  });

  it("reads the newest act as the current state, stably", async () => {
    const scope = await createContentScope(database);
    const admin = await staffActor("global_admin");
    let now = clock;
    for (const enabled of [true, false, true]) {
      expect((await act(admin, scope.certificationId, enabled, now)).ok).toBe(
        true,
      );
      now += 1;
    }
    const firstRead = await readProEnablementDetail(
      database,
      scope.certificationId,
    );
    const secondRead = await readProEnablementDetail(
      database,
      scope.certificationId,
    );
    expect(firstRead?.record).toEqual({ enabled: true, effectiveAt: clock + 2 });
    expect(firstRead?.history).toHaveLength(3);
    expect(firstRead?.history.map((entry) => entry.enabled)).toEqual([
      true,
      false,
      true,
    ]);
    expect(secondRead).toEqual(firstRead);
    expect(await readProEnablementDetail(database, "no-such-exam")).toBeNull();
  });

  it("treats storage as a fact and null as not offered", () => {
    expect(isProOffered(null)).toBe(false);
    expect(isProOffered({ enabled: false, effectiveAt: clock })).toBe(false);
    expect(isProOffered({ enabled: true, effectiveAt: clock })).toBe(true);
  });
});

describe("dashboard pro prompt", () => {
  async function learnerWithReadiness(
    certificationId: string,
    examVersionId: string,
    coverageEndMs: number,
  ): Promise<{ userId: string; tokenDigest: string }> {
    const userId = await createTestLearnerUser(database);
    const { tokenDigest } = await createTestSessionCredentials(
      database,
      userId,
      { now: clock, expiresAt: clock + 60 * 60 * 1000 },
    );
    await grantTestLearnerAccess(database, userId, certificationId, {
      startsAt: clock - 86_400_000,
      expiresAt: coverageEndMs,
    });
    await database
      .prepare(
        `INSERT INTO readiness_snapshots (
           id, user_id, certification_id, exam_version_id, formula_version,
           band, score, is_ready, mocks_count, questions_count, basis_json,
           next_action_json, source_attempt_id, computed_at
         ) VALUES (?, ?, ?, ?, ?, 'ready', 80, 1, 2, 40, ?, NULL, NULL, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        certificationId,
        examVersionId,
        readinessFormulaVersion,
        JSON.stringify({ mocks: 2, questions: 40, blueprintWeighted: false }),
        clock,
      )
      .run();
    return { userId, tokenDigest };
  }

  async function proPrompt(
    userId: string,
    tokenDigest: string,
  ): Promise<boolean | undefined> {
    const dashboard = await getLearnerDashboard(
      database,
      userId,
      tokenDigest,
      clock,
    );
    return dashboard.groups[0]?.readiness?.proPrompt;
  }

  it("flips only after a Global Admin enables Pro for the exam", async () => {
    const scope = await createContentScope(database);
    const learner = await learnerWithReadiness(
      scope.certificationId,
      scope.examVersionId,
      addTerm(clock, proTerm),
    );
    expect(await proPrompt(learner.userId, learner.tokenDigest)).toBe(false);

    const admin = await staffActor("global_admin");
    expect((await act(admin, scope.certificationId, true)).ok).toBe(true);
    expect(await proPrompt(learner.userId, learner.tokenDigest)).toBe(true);
  });

  it("stays false when Standard does not cover a full Pro term", async () => {
    const scope = await createContentScope(database);
    const learner = await learnerWithReadiness(
      scope.certificationId,
      scope.examVersionId,
      addTerm(clock, proTerm) - 1,
    );
    const admin = await staffActor("global_admin");
    expect((await act(admin, scope.certificationId, true)).ok).toBe(true);
    expect(await proPrompt(learner.userId, learner.tokenDigest)).toBe(false);
  });
});

it("restricts operations, omits contact and provider details and audits order lookups", async () => {
  const admin = await staffActor("global_admin");
  const manager = await staffActor("manager");
  const report = (actor?: StaffActor, query = "") =>
    application.fetch(
      new Request(origin + "/api/admin/commerce/operations" + query, {
        headers: {
          "CF-Connecting-IP": testerIp,
          Cookie: "certpath_session=" + (actor?.cookie ?? ""),
        },
      }),
      bindings,
    );
  expect((await report()).status).toBe(401);
  expect((await report(manager)).status).toBe(403);
  expect((await report(admin, "?status=bad")).status).toBe(400);
  const before = (await (await report(admin)).json()) as {
    activeStudents: number;
  };
  const { certificationId } = await createContentScope(database);
  const user = await createTestLearnerUser(database);
  await grantTestLearnerAccess(database, user, certificationId, {
    startsAt: clock - 1000,
    expiresAt: clock + 86400000,
  });
  const checkoutId = "chk_" + crypto.randomUUID();
  await database
    .prepare(
      `INSERT INTO commerce_checkouts
    (id,user_id,certification_id,sku,client_checkout_key,request_fingerprint,currency,total_minor,status,provider,created_at,updated_at,expires_at)
    VALUES (?,?,?,'standard-3m','private-client-key',?,'USD',5900,'pending','stripe-test',?,?,?)`,
    )
    .bind(
      checkoutId,
      user,
      certificationId,
      "a".repeat(64),
      clock,
      clock,
      clock + 100000,
    )
    .run();
  const result = await report(admin);
  expect(result.headers.get("Cache-Control")).toContain("no-store");
  const data = await result.json();
  expect(data).toMatchObject({
    activeStudents: before.activeStudents + 1,
    revenue: [],
    activity: expect.any(Array),
    coverage: expect.arrayContaining([
      expect.objectContaining({ certificationId, students: 1, expiring: 1 }),
    ]),
    orders: [{ id: checkoutId, amount: 5900, linked: false }],
    totals: [{ orders: 1, amount: 5900, status: "pending" }],
  });
  expect(JSON.stringify(data)).not.toContain(user);
  expect(JSON.stringify(data)).not.toContain("private-client-key");
  expect(await (await report(admin, "?status=paid")).json()).toMatchObject({
    orders: [],
  });
  const lookup = (actor: StaffActor) =>
    application.fetch(
      new Request(origin + "/api/admin/learners/lookup", {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          "CF-Connecting-IP": testerIp,
          "X-CSRF-Token": actor.token,
          Cookie: "certpath_session=" + actor.cookie,
        },
        body: JSON.stringify({ checkoutId }),
      }),
      bindings,
    );
  expect((await lookup(manager)).status).toBe(403);
  expect(await (await lookup(admin)).json()).toMatchObject({
    items: [{ userId: user }],
  });
  await database.prepare(
    "UPDATE commerce_checkouts SET status='paid',paid_at=? WHERE id=?",
  ).bind(clock, checkoutId).run();
  expect(await (await report(admin, "?status=expired")).json()).toMatchObject({
    orders: [],
    revenue: [{ day: Math.floor(clock / 86400000), provider: "stripe-test", currency: "USD", amount: 5900 }],
  });
});

it("protects administration and atomically applies reviewed sandbox decisions", async () => {
  const admin = await staffActor("global_admin"),
    manager = await staffActor("manager");
  const { certificationId: exam } = await createContentScope(database);
  const user = await createTestLearnerUser(database);
  const until = clock + 86400000;
  await grantTestLearnerAccess(database, user, exam, {
    startsAt: clock - 1000,
    expiresAt: until,
  });
  const { readTools, writeTool } = await import("../src/admin-tools.ts");
  const { projectOffers } = await import("../src/commerce/checkouts.ts");
  const actor = {
    userId: admin.userId,
    tokenDigest: await digestFor(admin),
    role: "global_admin" as const,
  };
  const write = (input: import("@certpath/contracts").ToolAction) =>
    writeTool(database, input, clock, exam, actor, staffPolicy);
  const read = (
    view: import("@certpath/contracts").ToolQuery["view"],
    search = "",
  ) =>
    readTools(
      database,
      { view, search, page: 1 },
      clock,
      exam,
      actor,
      staffPolicy,
    );
  const route = (who: StaffActor, change = false, csrf = who.token) =>
    application.fetch(
      new Request(
        origin + "/api/admin/commerce/tools" + (change ? "/change" : ""),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: "certpath_session=" + who.cookie,
            Origin: origin,
            "X-CSRF-Token": csrf,
            "CF-Connecting-IP": testerIp,
          },
          body: JSON.stringify(
            change
              ? { target: user, reason: "support", action: "cancel" }
              : { view: "Directory" },
          ),
        },
      ),
      bindings,
    );
  expect((await route(manager)).status).toBe(403);
  expect((await route(manager, true)).status).toBe(403);
  expect((await route(admin, false, "invalid")).status).toBe(400);
  expect((await route(admin, true)).status).toBe(403);
  const students = (students: import("@certpath/contracts").StudentFilters) =>
    readTools(database, {view:"Directory", students, search:user, page:1}, clock, exam, actor, staffPolicy);
  expect((await students({access:"expiring",exam})).rows[0]?.student?.memberships)
    .toMatchObject([{plan:"standard",state:"active",end:until}]);
  expect((await students({access:"expired"})).studentTotals?.matched).toBe(0);
  expect((await students({expiresUntil:until})).rows).toHaveLength(0);
  expect((await students({expiresFrom:until})).rows).toHaveLength(1);
  expect((await route(admin)).status).toBe(200);
  expect((await read("Directory", user)).rows.map((r) => r.id)).toEqual([user]);
  expect((await read("Directory", manager.userId)).rows).toHaveLength(0);
  expect((await read("Staff", manager.userId)).rows[0]?.status).toBe("manager");
  const directory=(staff:import("@certpath/contracts").StaffFilters={},search="")=>readTools(database,{view:"Staff",page:1,staff,search},clock,exam,actor,staffPolicy)
  const email="directory-masked@example.test"
  await database.prepare("INSERT INTO staff_password_credentials(user_id,email,email_normalized,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)").bind(manager.userId,email,email,"x".repeat(90),clock,clock).run()
  const lookup=await directory({},email.toUpperCase())
  expect(lookup.rows.map(r=>r.id)).toEqual([manager.userId])
  expect(JSON.stringify(lookup)).not.toContain(email)
  expect((await directory({},"@example.test")).rows).toHaveLength(0)
  expect((await directory({},manager.userId.slice(0,8)+"…"+manager.userId.slice(-4))).rows[0]?.id).toBe(manager.userId)
  expect(await database.prepare("SELECT subject_id FROM audit_events WHERE action='staff_contact_lookup' AND subject_type='staff' AND actor_user_id=?").bind(admin.userId).first()).toEqual({subject_id:manager.userId})
  const self=await directory({member:admin.userId},"Global Admin")
  expect(self.rows[0]).toMatchObject({editable:false,staff:{role:"global_admin",state:"active",self:true}})
  expect(self.staffTotals?.matched).toBe(1)
  expect(self.staffTotals!.total).toBeGreaterThanOrEqual(2)
  expect((await directory({member:manager.userId,unassigned:true,mfa:"none"})).rows[0]?.staff?.sessions).toBeGreaterThan(0)
  expect((await directory({member:manager.userId,examId:exam})).rows).toHaveLength(0)
  expect((await directory({member:admin.userId,examId:exam})).rows).toHaveLength(1)
  expect((await directory({member:user})).rows).toHaveLength(0)
  expect((await directory({state:"disabled",member:manager.userId})).rows).toHaveLength(0)
  expect(JSON.stringify(self)).not.toMatch(/secret|password_hash|token_digest|ciphertext/)
  expect((await read("Prices")).rows).toHaveLength(3);
  const price = {
    action: "price",
    target: "standard-3m",
    examId: exam,
    cents: 6000,
    discount: 10,
    version: 0,
    reason: "promotion",
  } as const;
  expect(await write(price)).toBe(true);
  expect(await write(price)).toBe(false);
  const offers = await projectOffers(database, {
    userId: user,
    certificationId: exam,
    now: clock,
    sandbox: true,
  });
  expect(offers.ok && offers.value.offers[0]?.amountMinor).toBe(5400);
  const { createCheckout } = await import("../src/commerce/checkouts.ts");
  const { sandboxOrigin } = await import("../src/security/staging-gate.ts");
  let captured = 0;
  const created = await createCheckout(
    database,
    {
      name: "stripe-test",
      live: false,
      async createCheckout(input) {
        captured = input.totalMinor;
        return {
          expiresAt: input.expiresAt,
          sessionRef: crypto.randomUUID(),
          redirectUrl: "https://checkout.stripe.com/test",
        };
      },
      async refund() {
        throw Error("unexpected refund");
      },
      async verifyEvent() {
        throw Error("unexpected webhook");
      },
    },
    {
      userId: await createTestLearnerUser(database),
      certificationId: exam,
      origin: sandboxOrigin,
      legacy: exam,
      sku: "standard-3m",
      now: clock,
      clientCheckoutKey: crypto.randomUUID(),
    },
  );
  expect(created.ok).toBe(true);
  expect(captured).toBe(5400);
  const target = (await read("Access", user)).rows[0]!.id;
  const extend = {
    action: "extend",
    target,
    reason: "support",
    until,
  } as const;
  expect(await write(extend)).toBe(true);
  expect(await write(extend)).toBe(false);
  const extra = (await read("Access", user)).rows[0]!;
  expect(extra.at).toBe(until + 30 * 86400000);
  expect((await students({access:"expiring"})).rows).toHaveLength(0);
  expect((await students({payment:"pending"})).rows).toHaveLength(0);
  expect((await students({sort:"expiry"})).rows[0]?.student?.memberships)
    .toMatchObject([{plan:"standard",state:"active",end:extra.at}]);
  expect(
    await write({ action: "cancel", target: extra.id, reason: "correction" }),
  ).toBe(true);
  expect(
    await write({
      action: "assign",
      target: manager.userId,
      examId: exam,
      reason: "staffing",
    }),
  ).toBe(true);
  expect((await directory({member:manager.userId,examId:exam})).rows[0]?.assigned).toContain(exam)
  expect((await directory({member:manager.userId,unassigned:true})).rows).toHaveLength(0)
  expect(
    await write({
      action: "unassign",
      target: manager.userId,
      examId: exam,
      reason: "staffing",
    }),
  ).toBe(true);
  expect(
    await write({ action: "logout", target: admin.userId, reason: "security" }),
  ).toBe(false);
  expect(
    await write({
      action: "logout",
      target: manager.userId,
      reason: "security",
    }),
  ).toBe(true);
  expect((await read("Audit", "admin_price")).rows).toHaveLength(1);
  const checkout = "chk_" + crypto.randomUUID();
  await database
    .prepare(
      `INSERT INTO commerce_checkouts
 (id,user_id,certification_id,sku,client_checkout_key,request_fingerprint,currency,total_minor,status,provider,created_at,updated_at,expires_at,paid_at)
 VALUES (?,?,?,'standard-3m','support-example',?,'USD',5900,'paid','stripe-test',?,?,?,?)`,
    )
    .bind(
      checkout,
      user,
      exam,
      "b".repeat(64),
      clock,
      clock,
      clock + 10000,
      clock,
    )
    .run();
  expect(
    await write({
      action: "review",
      target: checkout,
      reason: "support",
      version: 0,
    }),
  ).toBe(true);
  const review = (await read("Refunds", checkout)).rows[0]!;
  expect(review.status).toBe("in review");
  expect(
    await write({
      action: "close",
      target: checkout,
      reason: "correction",
      version: review.version!,
    }),
  ).toBe(true);
  expect(
    (
      await database
        .prepare("SELECT status FROM commerce_checkouts WHERE id=?")
        .bind(checkout)
        .first<{ status: string }>()
    )?.status,
  ).toBe("paid");
}, 30000);

it("atomically reviews staff scope and role changes, protects admins and rejects stale submissions",async()=>{
 const {changeStaffAccess}=await import("../src/staff-access.ts")
 const {staffDirectory}=await import("../src/staff-directory.ts")
 const admin=await staffActor("global_admin"),manager=await staffActor("manager")
 const actor={userId:admin.userId,tokenDigest:await digestFor(admin),role:"global_admin" as const}
 const a=(await createContentScope(database)).certificationId,b=(await createContentScope(database)).certificationId
 const profile=async()=> (await staffDirectory(database,{view:"Staff",staff:{member:manager.userId},search:"",page:1},clock,actor,staffPolicy)).rows[0]!
 const original=await profile()
 const input={target:manager.userId,previousRole:"manager" as const,role:"manager" as const,revision:original.staff!.revision!,reason:"staffing" as const,confirmed:true as const,exams:[a,b]}
 const save=(body:import("@certpath/contracts").StaffAccessChange)=>changeStaffAccess(database,actor,staffPolicy,clock,body)
 const own=(await staffDirectory(database,{view:"Staff",staff:{member:admin.userId},search:"",page:1},clock,actor,staffPolicy)).rows[0]!
 const demote={...input,target:admin.userId,previousRole:"global_admin" as const,revision:own.staff!.revision!}
 expect(await save(demote)).toBe(false)
 const restricted={userId:manager.userId,role:"manager" as const,tokenDigest:await digestFor(manager)}
 expect(await changeStaffAccess(database,restricted,staffPolicy,clock,demote)).toBe(false)
 expect(await changeStaffAccess(database,{...restricted,role:"global_admin"},staffPolicy,clock,demote)).toBe(false)
 expect(await save({...input,exams:[a,"missing"]})).toBe(false)
 expect(await save({...input,exams:[a,a]})).toBe(false)
 expect(await save(input)).toBe(true)
 expect((await profile()).assigned?.sort()).toEqual([a,b].sort())
 expect(await save({...input,exams:[]})).toBe(false)
 const current=await profile()
 expect(await save({...input,revision:current.staff!.revision!})).toBe(false)
 expect(await save({...input,revision:current.staff!.revision!,role:"global_admin",exams:[]})).toBe(true)
 const promoted=await profile()
 expect(promoted.staff).toMatchObject({role:"global_admin",sessions:0})
 expect(await save({...input,previousRole:"global_admin",revision:promoted.staff!.revision!,exams:[b]})).toBe(true)
 expect((await profile()).assigned).toEqual([b])
 const events=await database.prepare("SELECT action FROM audit_events WHERE subject_id=? AND actor_user_id=?").bind(manager.userId,admin.userId).all<{action:string}>()
 expect(events.results.map(e=>e.action)).toEqual(expect.arrayContaining(["staff_scope_changed","staff_promoted_to_global_admin","staff_demoted_to_manager","manager_assignment_granted","manager_assignment_revoked"]))
})

it("staff lifecycle replaces, redeems and revokes private links and restores suspended roles",{timeout:30000},async()=>{
 const {lifecycle,redeemStaff}=await import("../src/staff-lifecycle.ts")
 const admin=await staffActor("global_admin")
 const actor={userId:admin.userId,tokenDigest:await digestFor(admin),role:"global_admin" as const}
 const run=(x:import("@certpath/contracts").Lifecycle)=>lifecycle(database,actor,staffPolicy,clock,x)
 const email="new-staff@example.test",password=crypto.randomUUID()
 const exam=(await createContentScope(database)).certificationId
 const invite={action:"invite",email,role:"manager",exams:[exam],confirmed:true} as const
 const issue=()=>run({...invite,exams:[exam]})
 const first=await issue() as {token:string}
 expect(first.token).toHaveLength(43)
 expect(await issue()).toBeNull()
 const pending=async()=>((await run({action:"pending"})) as {rows:{id:string}[]}).rows[0]!.id
 const next=await run({action:"replace",id:await pending(),confirmed:true}) as {token:string}
 const redeem=(token:string,time=clock)=>redeemStaff(database,time,{token,email,password})
 expect(await redeem(first.token)).toBe(false)
 expect(await redeem(next.token,clock+86400000)).toBe(false)
 expect(await redeem(next.token)).toBe(true)
 expect(await redeem(next.token)).toBe(false)
 const target=(await database.prepare("SELECT user_id FROM staff_password_credentials WHERE email=?").bind(email).first<{user_id:string}>())!.user_id
 const {staffDirectory}=await import("../src/staff-directory.ts")
 const profile=async()=> (await staffDirectory(database,{view:"Staff",staff:{member:target},search:"",page:1},clock,actor,staffPolicy)).rows[0]!
 expect((await profile()).assigned).toEqual([exam])
 const act=async(action:"suspend"|"reactivate"|"reset")=>run({action,target,revision:(await profile()).staff!.revision!,confirmed:true})
 const reset=await act("reset") as {token:string}
 expect(await redeem(reset.token)).toBe(true)
 const other=await act("reset") as {token:string}
 await run({action:"revoke",id:await pending(),confirmed:true})
 expect(await redeem(other.token)).toBe(false)
 const last=await act("reset") as {token:string}
 await act("suspend")
 expect((await profile()).staff?.state).toBe("inactive")
 expect(await redeem(last.token)).toBe(false)
 await act("reactivate")
 expect((await profile()).assigned).toEqual([exam])
 expect(JSON.stringify(await run({action:"activity",target}))).toContain("staff_reactivated")
})

it("limits staff reviews to admins, redacts failures and ends only the selected staff session",async()=>{
 const {staffSecurity,recordStaffFailure}=await import("../src/staff-security.ts")
 const admin=await staffActor("global_admin"),manager=await staffActor("manager")
 const actor={userId:admin.userId,tokenDigest:await digestFor(admin),role:"global_admin" as const}
 const target=manager.userId
 const managerDigest=await digestFor(manager)
 const run=(q:import("@certpath/contracts").SecurityQuery)=>staffSecurity(database,actor,staffPolicy,clock,q)
 expect(await staffSecurity(database,{...actor,userId:target,tokenDigest:managerDigest},staffPolicy,clock,{action:"review"})).toBeNull()
 const initial=await run({action:"review"}) as import("@certpath/contracts").StaffReview
 await recordStaffFailure(database,clock,target,"password")
 await recordStaffFailure(database,clock,null,"password")
 await recordStaffFailure(database,clock-86400001,target,"mfa")
 const snapshot=await run({action:"export"}) as import("@certpath/contracts").StaffReview
 expect(snapshot.failed).toBe(initial.failed+2)
 expect(snapshot.members.find(x=>x.id===target)?.failed).toBe(1)
 expect(JSON.stringify(snapshot)).not.toContain(managerDigest)
 const events=await run({action:"audit",failures:true,search:target}) as import("@certpath/contracts").StaffAuditPage
 expect(events.events.map(e=>e.action)).toEqual(["staff_password_failed"])
 const user=snapshot.sessions.find(x=>x.user===target)!
 const end={action:"end" as const,target,session:user.key,confirmed:true as const}
 expect(await run({...end,target:actor.userId,session:snapshot.sessions.find(x=>x.user===actor.userId)!.key})).toBeNull()
 expect(await run(end)).toEqual({ended:true})
 expect(await run(end)).toBeNull()
 const after=await run({action:"review"}) as import("@certpath/contracts").StaffReview
 expect(after.sessions.some(s=>s.key===user.key)).toBe(false)
})

it("separates student accounts from trial, expired and missing plans across pages", async () => {
  const admin = await staffActor("global_admin");
  const actor = {
    userId: admin.userId,
    tokenDigest: await digestFor(admin),
    role: "global_admin" as const,
  };
  const { readTools } = await import("../src/admin-tools.ts");
  const { certificationId: exam } = await createContentScope(database);
  const { certificationId: other } = await createContentScope(database);
  const user = await createTestLearnerUser(database);
  const page = (
    students: import("@certpath/contracts").StudentFilters = {},
    search = user,
    page = 1,
  ) =>
    readTools(
      database,
      { view: "Directory", students, search, page },
      clock,
      exam,
      actor,
      staffPolicy,
    );
  expect(
    (await page({ access: "none", account: "active" })).rows[0]?.student
      ?.memberships,
  ).toEqual([]);
  await grantTestLearnerAccess(database, user, exam, {
    startsAt: clock - 10000,
    expiresAt: clock - 100,
  });
  await database
    .prepare("INSERT INTO exam_trials VALUES (?,?,?,?,?)")
    .bind(user, other, clock - 10, clock + 1000, "[]")
    .run();
  expect((await page({ access: "active", plan: "trial" })).rows).toHaveLength(
    1,
  );
  expect((await page({ access: "active", paidOnly: true })).rows).toHaveLength(
    0,
  );
  expect((await page({ access: "expired", exam: other })).rows).toHaveLength(0);
  expect((await page({ access: "expired", exam })).rows).toHaveLength(1);
  expect((await page({ review: "duplicate" })).rows).toHaveLength(0);
  const contact = "shared-test@example.test";
  const alias = "shared-test+study@example.test";
  const otherLearner = await createTestLearnerUser(database);
  await database
    .prepare(
      "INSERT INTO learner_email_sign_in_invites(email_normalized,user_id,created_at) VALUES(?,?,?)",
    )
    .bind(contact, user, clock)
    .run();
  await database
    .prepare(
      "INSERT INTO learner_password_credentials(user_id,email,email_normalized,subject,created_at,updated_at) VALUES(?,?,?,?,?,?)",
    )
    .bind(otherLearner, alias, alias, crypto.randomUUID(), clock, clock)
    .run();
  const flagged = await page({ review: "duplicate" });
  expect(flagged.rows[0]?.student?.attention).toBe(true);
  expect(JSON.stringify(flagged)).not.toContain(contact);
  expect(
    (await page({ joinedFrom: (await page()).rows[0]!.at! + 1 })).rows,
  ).toHaveLength(0);
  const prefix = "student-page-" + crypto.randomUUID();
  await database.batch(
    Array.from({ length: 21 }, (_, i) =>
      database
        .prepare("INSERT INTO users(id,created_at,updated_at) VALUES(?,?,?)")
        .bind(prefix + i, clock + i, clock + i),
    ),
  );
  const first = await page({ sort: "oldest" }, prefix);
  const second = await page({ sort: "oldest" }, prefix, 2);
  expect(first.more).toBe(true);
  expect(first.studentTotals?.matched).toBe(21);
  expect(first.rows).toHaveLength(20);
  expect(second.rows.map((r) => r.id)).toEqual([prefix + "20"]);
  expect(second.more).toBe(false);
});
