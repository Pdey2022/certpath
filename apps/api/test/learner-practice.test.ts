import { recordProEnablement } from "../src/security/pro-enablement.ts";
import { selectAdaptive } from "../src/adaptive.ts";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { api, expireInactiveLearners } from "../src/index.ts";
import { graceWindowMs } from "../src/entitlements.ts";
import type { SecurityDatabase } from "../src/security/database.ts";
import {
  createQuestionRevision,
  publishQuestionRevision,
  recordQuestionReview,
  retirePublishedQuestion,
  submitQuestionForReview,
} from "../src/security/content.ts";
import {
  getPracticeAttempt,
  shufflePracticeOptions,
} from "../src/security/practice.ts";
import {
  createTestIdentity,
  createTestSessionCredentials,
  grantTestLearnerAccess,
  replaceGrantExpiry,
} from "./factories.ts";
import {
  contentMfaPolicy,
  contentOperation,
  createContentScope,
  publishFixtureQuestion,
  validQuestionContent,
} from "./content-fixtures.ts";

const database: SecurityDatabase = env.DB;

it("maps all 24 draws to distinct permutations without separating option fields", () => {
  const seen = new Set<string>();
  for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 2; c++) {
    const draws = [a, b, c];
    const copy = [...validQuestionContent.options];
    shufflePracticeOptions(copy, size => {
      expect(size).toBe(draws.length + 1);
      return draws.shift()!;
    });
    expect(new Set(copy)).toEqual(new Set(validQuestionContent.options));
    seen.add(copy.map(option => option.key).join(""));
  }
  expect(seen.size).toBe(24);
});
const origin = "https://certpath.example.test";
const secret = "local-worker-test-csrf-secret-with-enough-entropy";

interface Learner {
  userId: string;
  tokenDigest: string;
  rawToken: string;
  certificationId: string;
  bindings: {
    DB: SecurityDatabase;
    PUBLIC_SITE_ORIGIN: string;
    CSRF_HMAC_SECRET: string;
  };
}

async function createLearner(
  certificationId: string,
  options: { sessionNow?: number; expiresAt?: number } = {},
): Promise<Learner> {
  const identity = await createTestIdentity(database);
  const sessionNow = options.sessionNow ?? Date.now();
  const credentials = await createTestSessionCredentials(
    database,
    identity.userId,
    {
      now: sessionNow,
      expiresAt: options.expiresAt ?? sessionNow + 60 * 60 * 1000,
    },
  );
  await grantTestLearnerAccess(database, identity.userId, certificationId);
  return {
    userId: identity.userId,
    tokenDigest: credentials.tokenDigest,
    rawToken: credentials.rawToken,
    certificationId,
    bindings: {
      DB: database,
      PUBLIC_SITE_ORIGIN: origin,
      CSRF_HMAC_SECRET: secret,
    },
  };
}

const publishQuestion = publishFixtureQuestion.bind(null, database);

function url(path: string): string {
  return `https://certpath.example.test/api/practice${path}`;
}

async function csrf(learner: Learner): Promise<string> {
  const response = await api.fetch(
    new Request(url("/csrf"), {
      headers: { Cookie: `certpath_session=${learner.rawToken}` },
    }),
    learner.bindings,
  );
  if (!response.ok) throw new Error(`Practice CSRF request failed: ${response.status}`);
  const body = (await response.json()) as { csrfToken: string };
  return body.csrfToken;
}

async function request(
  learner: Learner,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    csrf?: boolean;
    origin?: string | null;
  } = {},
): Promise<Response> {
  const method = options.method ?? "GET";
  const headers = new Headers({
    Cookie: `certpath_session=${learner.rawToken}`,
  });
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (method !== "GET" && options.csrf !== false) {
    headers.set("Origin", options.origin ?? origin);
    headers.set("X-CSRF-Token", await csrf(learner));
  } else if (options.origin !== undefined && options.origin !== null) {
    headers.set("Origin", options.origin);
  }
  return api.fetch(
    new Request(url(path), {
      method,
      headers,
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    }),
    learner.bindings,
  );
}

async function createTimedMock(
  learner: Learner,
  scope: Awaited<ReturnType<typeof createContentScope>>,
  requestId = crypto.randomUUID(),
) {
  const response = await request(learner, "/mocks", {
    method: "POST",
    body: {
      certificationId: scope.certificationId,
      examVersionId: scope.examVersionId,
      requestId,
    },
  });
  return {
    response,
    body: await response.json() as {
      attempt: {
        id: string;
        version: number;
        state: string;
        currentPosition: number;
        durationSeconds: number;
        questionCount: number;
        startedAt: number;
        deadlineAt: number;
        completionReason: string | null;
        correctCount?: number;
      };
      serverNow: number;
      items: Array<{
        position: number;
        revisionId: string;
        stem: string;
        selectedOptionKey?: string;
        correctOptionKey?: string;
        isCorrect?: boolean;
        options: Array<{ key: string; text: string; explanation?: string }>;
      }>;
    },
  };
}

async function publishTimedMockQuestions(
  scope: Awaited<ReturnType<typeof createContentScope>>,
  count = 10,
) {
  const questions = [];
  for (let index = 0; index < count; index += 1) {
    questions.push(
      await publishQuestion(scope, `timed-mock-${crypto.randomUUID()}-${index}`),
    );
  }
  return questions;
}

function assertPrivate(response: Response): void {
  expect(response.headers.get("cache-control")).toContain("private");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(response.headers.get("x-request-id")).toBeTruthy();
}

async function createPractice(
  learner: Learner,
  scope: Awaited<ReturnType<typeof createContentScope>>,
  questionCount: number,
  requestId = crypto.randomUUID(),
) {
  const response = await request(learner, "/attempts", {
    method: "POST",
    body: {
      certificationId: scope.certificationId,
      examVersionId: scope.examVersionId,
      questionCount,
      domainId: scope.domainId,
      requestId,
    },
  });
  return { response, body: await response.json() as {
    attempt: {
      id: string;
      version: number;
      currentPosition: number;
      state: string;
      correctCount?: number;
      filters: { domainId?: string; difficulty?: string };
    };
    items: Array<{
      position: number;
      revisionId: string;
      stem: string;
      options: Array<{ key: string; text: string; explanation?: string }>;
      selectedOptionKey?: string;
      correctOptionKey?: string;
      isCorrect?: boolean;
    }>;
  } };
}

describe("protected learner practice Worker/D1 boundary", () => {
  it("returns bounded authorized progress summaries without question content", async () => {
    const scope = await createContentScope(database);
    await Promise.all([
      publishQuestion(scope, `dashboard-${crypto.randomUUID()}-1`),
      publishQuestion(scope, `dashboard-${crypto.randomUUID()}-2`),
    ]);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const { response: created, body } = await createPractice(learner, scope, 2);
    expect(created.status).toBe(201);
    const timedMock = await createTimedMock(learner, scope);
    expect(timedMock.response.status).toBe(201);
    const saved = await request(
      learner,
      `/attempts/${body.attempt.id}/answers`,
      {
        method: "POST",
        body: {
          expectedVersion: 1,
          requestId: crypto.randomUUID(),
          selectedOptionKey: "A",
        },
      },
    );
    expect(saved.status).toBe(200);

    const dashboardResponse = await request(learner, "/dashboard");
    assertPrivate(dashboardResponse);
    expect(dashboardResponse.status).toBe(200);
    const dashboard = await dashboardResponse.json() as {
      groups: Array<{
        certificationId: string;
        examVersionId: string;
        resumable: Array<{
          id: string;
          kind: string;
          answeredCount: number;
          currentPosition: number;
          deadlineAt?: number;
        }>;
        completed: unknown[];
      }>;
    };
    expect(dashboard.groups).toHaveLength(1);
    expect(dashboard.groups[0]).toMatchObject({
      certificationId: scope.certificationId,
      examVersionId: scope.examVersionId,
      resumable: [
        {
          id: body.attempt.id,
          kind: "practice",
          answeredCount: 1,
          currentPosition: 1,
        },
        {
          id: timedMock.body.attempt.id,
          kind: "timed_mock",
          deadlineAt: timedMock.body.attempt.deadlineAt,
        },
      ],
      completed: [],
    });
    const serialized = JSON.stringify(dashboard);
    expect(serialized).not.toContain(validQuestionContent.stem);
    expect(serialized).not.toContain(validQuestionContent.options[0]?.text);
    expect(serialized).not.toContain(validQuestionContent.options[0]?.explanation);

    vi.setSystemTime(timedMock.body.attempt.deadlineAt);
    try {
      const timedOutResult = await request(
        learner,
        `/mocks/${timedMock.body.attempt.id}`,
      );
      assertPrivate(timedOutResult);
      expect(timedOutResult.status).toBe(200);
      expect(await timedOutResult.json()).toMatchObject({
        attempt: { state: "completed", completionReason: "timed_out" },
      });
      const afterTimeout = await request(learner, "/dashboard");
      expect(await afterTimeout.json()).toMatchObject({
        groups: [
          {
            resumable: [{ kind: "practice", id: body.attempt.id }],
            completed: [
              {
                kind: "timed_mock",
                id: timedMock.body.attempt.id,
                completionReason: "timed_out",
              },
            ],
          },
        ],
      });
    } finally {
      vi.useRealTimers();
    }

    const otherLearner = await createLearner(scope.certificationId);
    const otherDashboard = await request(otherLearner, "/dashboard");
    expect(await otherDashboard.json()).toMatchObject({ groups: [{ resumable: [], completed: [] }] });

    const otherScope = await createContentScope(database);
    await grantTestLearnerAccess(database, learner.userId, otherScope.certificationId);
    const multipleScopes = await request(learner, "/dashboard");
    const multipleScopeBody = await multipleScopes.json() as typeof dashboard;
    expect(multipleScopeBody.groups).toHaveLength(2);
    expect(
      multipleScopeBody.groups.find(
        (group) => group.certificationId === otherScope.certificationId,
      ),
    ).toMatchObject({ resumable: [], completed: [] });

    await replaceGrantExpiry(
      database,
      learner.userId,
      Date.now() - 1,
      scope.certificationId,
    );
    const expiredDashboard = await request(learner, "/dashboard");
    assertPrivate(expiredDashboard);
    const graceBody = await expiredDashboard.json() as typeof dashboard;
    // Completed mock results stay visible in grace. Unfinished attempts do not.
    expect(graceBody.groups).toHaveLength(2);
    const graceGroup = graceBody.groups.find(
      (group) => group.certificationId === scope.certificationId,
    );
    expect(graceGroup).toMatchObject({
      access: { state: "grace", graceDaysRemaining: 15 },
      resumable: [],
      completed: [{ kind: "timed_mock", id: timedMock.body.attempt.id }],
    });
    expect(
      graceBody.groups.find(
        (group) => group.certificationId === otherScope.certificationId,
      ),
    ).toMatchObject({ access: { state: "active" }, resumable: [], completed: [] });
  });

  it("creates immutable published snapshots, reveals answers only after submission, resumes, and locks completion", async () => {
    const scope = await createContentScope(database);
    const questions = await Promise.all([
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
    ]);
    const learner = await createLearner(scope.certificationId);

    const scopesResponse = await request(learner, "/scopes");
    assertPrivate(scopesResponse);
    expect(scopesResponse.status).toBe(200);
    expect(await scopesResponse.json()).toMatchObject({
      items: [
        {
          certificationId: scope.certificationId,
          examVersionId: scope.examVersionId,
        },
      ],
    });

    const { response, body } = await createPractice(learner, scope, 2);
    assertPrivate(response);
    expect(response.status).toBe(201);
    expect(body.attempt).toMatchObject({
      state: "in_progress",
      version: 1,
      currentPosition: 0,
      questionCount: 2,
    });
    expect(body.items).toHaveLength(2);
    expect(body.items[0]?.options.map((option) => option.key).sort()).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
    expect(body.attempt.filters).toEqual({ domainId: scope.domainId });
    expect(body.items[0]).not.toHaveProperty("correctOptionKey");
    expect(body.items[0]?.options[0]).not.toHaveProperty("explanation");
    expect(body.items[0]?.options[0]).not.toHaveProperty("correct");
    const firstItem = body.items[0]!;
    const answerRequestId = crypto.randomUUID();
    const firstAnswer = await request(learner, `/attempts/${body.attempt.id}/answers`, {
      method: "POST",
      body: {
        expectedVersion: 1,
        requestId: answerRequestId,
        selectedOptionKey: "A",
      },
    });
    assertPrivate(firstAnswer);
    expect(firstAnswer.status).toBe(200);
    const afterFirst = await firstAnswer.json() as typeof body;
    expect(afterFirst.attempt).toMatchObject({
      state: "in_progress",
      version: 2,
      currentPosition: 1,
    });
    expect(afterFirst.items.find((item) => item.position === firstItem.position))
      .toMatchObject({
        revisionId: firstItem.revisionId,
        selectedOptionKey: "A",
        correctOptionKey: "A",
        isCorrect: true,
      });
    expect(afterFirst.items[0]?.options[0]).toHaveProperty("explanation");
    const unanswered = afterFirst.items.find((item) => item.position === 1);
    expect(unanswered).not.toHaveProperty("correctOptionKey");
    expect(unanswered?.options[0]).not.toHaveProperty("explanation");
    const secondDeviceCredentials = await createTestSessionCredentials(
      database,
      learner.userId,
      { now: Date.now(), expiresAt: Date.now() + 60 * 60 * 1000 },
    );
    const secondDevice = {
      ...learner,
      tokenDigest: secondDeviceCredentials.tokenDigest,
      rawToken: secondDeviceCredentials.rawToken,
    };
    expect((await request(secondDevice,`/attempts/${body.attempt.id}`)).status).toBe(409);
    const transfer=async (who:Learner)=>{
      const state=await (await request(who,"/devices")).json() as {lease:string};
      const moved=await request(who,"/devices",{method:"POST",body:{action:"transfer",lease:state.lease}});
      expect(moved.status).toBe(200);
    };
    await transfer(secondDevice);
    const resumedOnSecondDevice = await request(
      secondDevice,
      `/attempts/${body.attempt.id}`,
    );
    expect(resumedOnSecondDevice.status).toBe(200);
    const resumed = await resumedOnSecondDevice.json() as typeof body;
    expect(resumed.items.map(item => item.options.map(o => o.key))).toEqual(
      body.items.map(item => item.options.map(o => o.key)),
    );
    expect(resumed.items[0]?.options).toEqual(afterFirst.items[0]?.options);
    expect(resumed.attempt).toMatchObject({
      version: 2,
      currentPosition: 1,
    });

    expect((await request(learner,`/attempts/${body.attempt.id}/answers`,{
      method:"POST",body:{expectedVersion:2,requestId:crypto.randomUUID(),selectedOptionKey:"A"},
    })).status).toBe(409);
    await transfer(learner);
    const replay = await request(learner, `/attempts/${body.attempt.id}/answers`, {
      method: "POST",
      body: {
        expectedVersion: 1,
        requestId: answerRequestId,
        selectedOptionKey: "A",
      },
    });
    expect(replay.status).toBe(200);
    expect((await replay.json()).attempt.version).toBe(2);
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM practice_answer_events WHERE attempt_id = ?")
        .bind(body.attempt.id)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });

    const secondAnswer = await request(learner, `/attempts/${body.attempt.id}/answers`, {
      method: "POST",
      body: {
        expectedVersion: 2,
        requestId: crypto.randomUUID(),
        selectedOptionKey: "B",
      },
    });
    expect(secondAnswer.status).toBe(200);
    const completed = await secondAnswer.json() as typeof body;
    expect(completed.attempt).toMatchObject({
      state: "completed",
      version: 3,
      currentPosition: 2,
      correctCount: 1,
    });
    expect((await request(learner, `/attempts/${body.attempt.id}`)).status).toBe(200);

    const locked = await request(learner, `/attempts/${body.attempt.id}/answers`, {
      method: "POST",
      body: {
        expectedVersion: 3,
        requestId: crypto.randomUUID(),
        selectedOptionKey: "A",
      },
    });
    expect(locked.status).toBe(409);
    assertPrivate(locked);

    const snapshot = await database
      .prepare(
        "SELECT question_id, question_revision_id FROM practice_attempt_items WHERE attempt_id = ? ORDER BY position",
      )
      .bind(body.attempt.id)
      .all<{ question_id: string; question_revision_id: string }>();
    expect(snapshot.results.map((item) => item.question_revision_id).sort()).toEqual(
      questions.map((question) => question.revisionId).sort(),
    );
    expect(await getPracticeAttempt(
      database,
      learner.userId,
      learner.tokenDigest,
      body.attempt.id,
      Date.now(),
    )).toMatchObject({ ok: true });
  });

  it("denies cross-user, cross-exam, expired-grant, and revoked-session access", async () => {
    const scope = await createContentScope(database);
    await publishQuestion(scope, `practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const { response, body } = await createPractice(learner, scope, 1);
    expect(response.status).toBe(201);

    const other = await createLearner(scope.certificationId);
    const crossUser = await request(other, `/attempts/${body.attempt.id}`);
    expect(crossUser.status).toBe(404);
    assertPrivate(crossUser);

    const otherScope = await createContentScope(database);
    const crossExam = await request(learner, "/attempts", {
      method: "POST",
      body: {
        certificationId: otherScope.certificationId,
        examVersionId: otherScope.examVersionId,
        questionCount: 1,
        requestId: crypto.randomUUID(),
      },
    });
    expect(crossExam.status).toBe(403);

    const sameCertificationOtherVersion = await createContentScope(database, {
      certificationId: scope.certificationId,
    });
    const crossVersionDomain = await request(learner, "/attempts", {
      method: "POST",
      body: {
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
        domainId: sameCertificationOtherVersion.domainId,
        questionCount: 1,
        requestId: crypto.randomUUID(),
      },
    });
    expect(crossVersionDomain.status).toBe(404);

    await replaceGrantExpiry(database, learner.userId, Date.now() - 1);
    const expiredScopes = await (await request(learner, "/scopes")).json();
    expect(expiredScopes).toMatchObject({ items: [] });
    const expiredAttempt = await request(learner, `/attempts/${body.attempt.id}`);
    expect(expiredAttempt.status).toBe(403);
    await grantTestLearnerAccess(database, learner.userId, scope.certificationId);
    const restored = await request(learner, `/attempts/${body.attempt.id}`);
    expect(restored.status).toBe(200);
    expect(await restored.json()).toMatchObject({
      attempt: { id: body.attempt.id, state: "in_progress", version: 1 },
    });

    const freshLearner = await createLearner(scope.certificationId);
    const fresh = await createPractice(freshLearner, scope, 1);
    expect(fresh.response.status).toBe(201);
    await database
      .prepare("UPDATE app_sessions SET revoked_at = ?, revocation_operation_id = ?, revoked_by_user_id = ? WHERE token_digest = ?")
      .bind(Date.now(), `practice-revoke:${crypto.randomUUID()}`, freshLearner.userId, freshLearner.tokenDigest)
      .run();
    expect((await request(freshLearner, `/attempts/${fresh.body.attempt.id}`)).status).toBe(401);

    const expiredSession = await createLearner(scope.certificationId, {
      sessionNow: Date.now() - 60_000,
      expiresAt: Date.now() - 1,
    });
    const expiredSessionResponse = await request(expiredSession, "/scopes");
    expect(expiredSessionResponse.status).toBe(401);
    assertPrivate(expiredSessionResponse);
  });

  it("makes concurrent start and answer retries idempotent and rejects stale versions", async () => {
    const scope = await createContentScope(database);
    await publishQuestion(scope, `practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const requestId = crypto.randomUUID();
    const startResults = await Promise.all([
      createPractice(learner, scope, 1, requestId),
      createPractice(learner, scope, 1, requestId),
    ]);
    expect(startResults.map((item) => item.response.status)).toEqual([201, 201]);
    expect(startResults[0]?.body.attempt.id).toBe(startResults[1]?.body.attempt.id);
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM practice_attempts WHERE user_id = ? AND create_request_id = ?")
        .bind(learner.userId, requestId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });

    const attemptId = startResults[0]!.body.attempt.id;
    const answer = {
      expectedVersion: 1,
      requestId: crypto.randomUUID(),
      selectedOptionKey: "A",
    };
    const answerResults = await Promise.all([
      request(learner, `/attempts/${attemptId}/answers`, { method: "POST", body: answer }),
      request(learner, `/attempts/${attemptId}/answers`, { method: "POST", body: answer }),
    ]);
    expect(answerResults.map((item) => item.status)).toEqual([200, 200]);
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM practice_answer_events WHERE attempt_id = ?")
        .bind(attemptId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });

    const stale = await request(learner, `/attempts/${attemptId}/answers`, {
      method: "POST",
      body: { ...answer, requestId: crypto.randomUUID(), selectedOptionKey: "B" },
    });
    expect(stale.status).toBe(409);
    expect((await request(learner, `/attempts/${attemptId}`)).status).toBe(200);
  });

  it("returns a coherent resume snapshot while another tab saves an answer", async () => {
    const scope = await createContentScope(database);
    await Promise.all([
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
    ]);
    const learner = await createLearner(scope.certificationId);
    const { response: created, body } = await createPractice(learner, scope, 2);
    expect(created.status).toBe(201);

    const secondDevice = learner; // Two tabs share one authenticated browser.
    const answerRequestId = crypto.randomUUID();
    const [savedResponse, concurrentResume] = await Promise.all([
      request(learner, `/attempts/${body.attempt.id}/answers`, {
        method: "POST",
        body: {
          expectedVersion: 1,
          requestId: answerRequestId,
          selectedOptionKey: "A",
        },
      }),
      request(secondDevice, `/attempts/${body.attempt.id}`),
    ]);
    expect(savedResponse.status).toBe(200);
    expect(concurrentResume.status).toBe(200);
    const saved = await savedResponse.json() as typeof body;
    const resumedDuringSave = await concurrentResume.json() as typeof body;

    const completedSnapshotIsVisible =
      resumedDuringSave.attempt.version === 2;
    expect(
      resumedDuringSave.attempt.currentPosition,
    ).toBe(completedSnapshotIsVisible ? 1 : 0);
    expect(resumedDuringSave.items.filter(
      (item) => item.selectedOptionKey !== undefined,
    )).toHaveLength(completedSnapshotIsVisible ? 1 : 0);
    expect(resumedDuringSave.items[0]?.selectedOptionKey).toBe(
      completedSnapshotIsVisible ? "A" : undefined,
    );
    expect(saved.attempt).toMatchObject({
      version: 2,
      currentPosition: 1,
    });
    expect(saved.items[0]).toMatchObject({
      selectedOptionKey: "A",
      isCorrect: true,
    });

    const resumedAfterSave = await request(
      secondDevice,
      `/attempts/${body.attempt.id}`,
    );
    const finalSnapshot = await resumedAfterSave.json() as typeof body;
    expect(finalSnapshot.attempt).toMatchObject({
      version: saved.attempt.version,
      currentPosition: saved.attempt.currentPosition,
      state: saved.attempt.state,
    });
    expect(finalSnapshot.items).toEqual(saved.items);
  });

  it("keeps the original question revision after publication replacement and retirement", async () => {
    const scope = await createContentScope(database);
    const question = await publishQuestion(scope, `practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const { response, body } = await createPractice(learner, scope, 1);
    expect(response.status).toBe(201);

    const correction = {
      ...validQuestionContent,
      stem: "A corrected synthetic question with preserved attempt history?",
    };
    const newRevision = await createQuestionRevision(
      database,
      scope.tokenDigest,
      {
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
        questionId: question.questionId,
        domainId: scope.domainId,
        topicId: scope.topicId,
        expectedLockVersion: 1,
        content: correction,
      },
      contentOperation("practice-correction"),
      contentMfaPolicy,
    );
    if (!newRevision.ok) throw new Error(`Could not create correction: ${newRevision.reason}`);
    const submitted = await submitQuestionForReview(
      database,
      scope.tokenDigest,
      { certificationId: scope.certificationId, revisionId: newRevision.value.revisionId },
      contentOperation("practice-correction-submit"),
      contentMfaPolicy,
    );
    if (!submitted.ok) throw new Error(`Could not submit correction: ${submitted.reason}`);
    const review = await recordQuestionReview(
      database,
      scope.tokenDigest,
      {
        certificationId: scope.certificationId,
        revisionId: newRevision.value.revisionId,
        decision: "approved",
        notes: "Synthetic correction approval",
      },
      contentOperation("practice-correction-review"),
      contentMfaPolicy,
    );
    if (!review.ok) throw new Error(`Could not approve correction: ${review.reason}`);
    const published = await publishQuestionRevision(
      database,
      scope.tokenDigest,
      {
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
        questionId: question.questionId,
        revisionId: newRevision.value.revisionId,
        expectedPointerVersion: 1,
      },
      contentOperation("practice-correction-publish"),
      contentMfaPolicy,
    );
    if (!published.ok) throw new Error(`Could not replace publication: ${published.reason}`);
    const retired = await retirePublishedQuestion(
      database,
      scope.tokenDigest,
      {
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
        questionId: question.questionId,
        expectedPointerVersion: 2,
      },
      contentOperation("practice-correction-retire"),
      contentMfaPolicy,
    );
    if (!retired.ok) throw new Error(`Could not retire publication: ${retired.reason}`);

    const restored = await request(learner, `/attempts/${body.attempt.id}`);
    expect(restored.status).toBe(200);
    const restoredBody = await restored.json() as typeof body;
    expect(restoredBody.items[0]).toMatchObject({
      revisionId: question.revisionId,
      stem: question.stem,
    });
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM practice_attempt_items WHERE attempt_id = ?")
        .bind(body.attempt.id)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });
  });

  it("rejects missing CSRF, wrong origin, and malformed or unsupported requests", async () => {
    const scope = await createContentScope(database);
    await publishQuestion(scope, `practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const path = "/attempts";
    const requestBody = {
      certificationId: scope.certificationId,
      examVersionId: scope.examVersionId,
      questionCount: 1,
      requestId: crypto.randomUUID(),
    };
    expect(
      (await request(learner, path, {
        method: "POST",
        body: requestBody,
        csrf: false,
      })).status,
    ).toBe(400);
    expect(
      (await request(learner, path, {
        method: "POST",
        body: requestBody,
        origin: "https://attacker.example",
      })).status,
    ).toBe(400);
    const unsupported = await api.fetch(
      new Request(url(path), {
        method: "POST",
        headers: {
          Cookie: `certpath_session=${learner.rawToken}`,
          Origin: origin,
          "X-CSRF-Token": await csrf(learner),
          "Content-Type": "text/plain",
        },
        body: "not json",
      }),
      learner.bindings,
    );
    expect(unsupported.status).toBe(415);
    assertPrivate(unsupported);

    const forgedIdentity = await request(learner, path, {
      method: "POST",
      body: {
        ...requestBody,
        userId: learner.userId,
        role: "global_admin",
        tokenDigest: learner.tokenDigest,
      },
    });
    expect(forgedIdentity.status).toBe(400);
    assertPrivate(forgedIdentity);
  });

  it("rolls back all staged snapshots when a mid-batch D1 write fails", async () => {
    const scope = await createContentScope(database);
    await Promise.all([
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
      publishQuestion(scope, `practice-${crypto.randomUUID()}`),
    ]);
    const learner = await createLearner(scope.certificationId);
    const requestId = crypto.randomUUID();
    const trigger = `test_fail_practice_snapshot_${crypto.randomUUID().replaceAll("-", "")}`;
    await database
      .prepare(
        `CREATE TRIGGER ${trigger}
         BEFORE INSERT ON practice_attempt_items
         WHEN NEW.position = 1
         BEGIN
           SELECT RAISE(ABORT, 'synthetic mid-batch failure');
         END`,
      )
      .run();
    try {
      const failed = await request(learner, "/attempts", {
        method: "POST",
        body: {
          certificationId: scope.certificationId,
          examVersionId: scope.examVersionId,
          questionCount: 2,
          requestId,
        },
      });
      assertPrivate(failed);
      expect(failed.status).toBe(503);
      expect(await failed.json()).toMatchObject({
        error: { code: "service_unavailable" },
      });
      expect(
        await database
          .prepare(
            "SELECT COUNT(*) AS count FROM practice_attempts WHERE user_id = ? AND create_request_id = ?",
          )
          .bind(learner.userId, requestId)
          .first<{ count: number }>(),
      ).toMatchObject({ count: 0 });
      expect(
        await database
          .prepare(
            `SELECT COUNT(*) AS count FROM practice_attempt_items AS item
             JOIN practice_attempts AS attempt ON attempt.id = item.attempt_id
             WHERE attempt.user_id = ? AND attempt.create_request_id = ?`,
          )
          .bind(learner.userId, requestId)
          .first<{ count: number }>(),
      ).toMatchObject({ count: 0 });
    } finally {
      await database.prepare(`DROP TRIGGER ${trigger}`).run();
    }
  });

  it("enforces the JSON byte cap while streaming chunked request bodies", async () => {
    const scope = await createContentScope(database);
    await publishQuestion(scope, `practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const token = await csrf(learner);
    const oversized = new TextEncoder().encode(
      JSON.stringify({
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
        questionCount: 1,
        requestId: crypto.randomUUID(),
        padding: "x".repeat(9000),
      }),
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(oversized.slice(0, 2048));
        controller.enqueue(oversized.slice(2048));
        controller.close();
      },
    });
    const tooLarge = await api.fetch(
      new Request(url("/attempts"), {
        method: "POST",
        headers: {
          Cookie: `certpath_session=${learner.rawToken}`,
          Origin: origin,
          "X-CSRF-Token": token,
          "Content-Type": "application/json",
        },
        body: stream,
        duplex: "half",
      } as RequestInit),
      learner.bindings,
    );
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toMatchObject({
      error: { code: "payload_too_large" },
    });
    assertPrivate(tooLarge);
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM practice_attempts WHERE user_id = ?")
        .bind(learner.userId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 0 });
  });

  it("runs a fixed mock with pinned snapshots, cross-session resume, stale-write protection, and one result", async () => {
    const scope = await createContentScope(database);
    const questions = await publishTimedMockQuestions(scope, 12);
    const learner = await createLearner(scope.certificationId);
    const requestId = crypto.randomUUID();
    const starts = await Promise.all([
    createTimedMock(learner, scope, requestId),
    createTimedMock(learner, scope, requestId),
    ]);
    expect(starts.map(({ response }) => response.status)).toEqual([201, 201]);
    const started = starts[0]!.body;
    expect(starts[1]!.body.attempt.id).toBe(started.attempt.id);
    expect(started.attempt).toMatchObject({
    state: "in_progress",
    version: 1,
    durationSeconds: 900,
    questionCount: 10,
    currentPosition: 0,
    });
    expect(started.attempt.deadlineAt - started.attempt.startedAt).toBe(900_000);
    expect(started.items).toHaveLength(10);
    expect(started.items.map((item) => item.position)).toEqual(
      Array.from({ length: 10 }, (_, position) => position),
    );
    expect(started.items[0]).not.toHaveProperty("correctOptionKey");
    expect(started.items[0]?.options[0]).not.toHaveProperty("explanation");
    assertPrivate(starts[0]!.response);
    expect(
    await database
      .prepare(
        "SELECT COUNT(*) AS count FROM timed_mock_attempts WHERE user_id = ? AND create_request_id = ?",
      )
      .bind(learner.userId, requestId)
      .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });

    const answerInput = {
    expectedVersion: 1,
    requestId: crypto.randomUUID(),
    position: 0,
    selectedOptionKey: "A",
    };
    const answerPath = `/mocks/${started.attempt.id}/answers`;
    const savedAnswers = await Promise.all([
    request(learner, answerPath, {
      method: "POST",
      body: answerInput,
    }),
    request(learner, answerPath, {
      method: "POST",
      body: answerInput,
    }),
    ]);
    expect(savedAnswers.map((response) => response.status)).toEqual([200, 200]);
    const savedAnswer = savedAnswers[0]!;
    assertPrivate(savedAnswer);
    expect(savedAnswer.status).toBe(200);
    const acknowledged = await savedAnswer.json();
    expect(acknowledged.attempt).toMatchObject({
    state: "in_progress",
    version: 2,
    currentPosition: 0,
    answeredCount: 1,
    });
    expect(acknowledged.items[0]).toMatchObject({
    revisionId: started.items[0]?.revisionId,
    selectedOptionKey: "A",
    });
    expect(acknowledged.items[0]).not.toHaveProperty("correctOptionKey");
    expect(acknowledged.items[0]?.options[0]).not.toHaveProperty("explanation");
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM timed_mock_commands WHERE attempt_id = ?")
        .bind(started.attempt.id)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });

    const stale = await request(learner, answerPath, {
    method: "POST",
    body: {
      ...answerInput,
      expectedVersion: 1,
      requestId: crypto.randomUUID(),
      selectedOptionKey: "B",
    },
    });
    assertPrivate(stale);
    expect(stale.status).toBe(409);

    const secondSessionCredentials = await createTestSessionCredentials(
    database,
    learner.userId,
    { now: Date.now(), expiresAt: Date.now() + 60 * 60 * 1000 },
    );
    const secondSession = {
    ...learner,
    rawToken: secondSessionCredentials.rawToken,
    tokenDigest: secondSessionCredentials.tokenDigest,
    };
    expect((await request(secondSession,`/mocks/${started.attempt.id}`)).status).toBe(409);
    const source=await (await request(secondSession,"/devices")).json() as {lease:string};
    expect((await request(secondSession,"/devices",{method:"POST",body:{action:"transfer",lease:source.lease}})).status).toBe(200);
    const resumed = await request(secondSession, `/mocks/${started.attempt.id}`);
    assertPrivate(resumed);
    expect(resumed.status).toBe(200);
    const resumedBody = await resumed.json();
    expect(resumedBody.attempt).toMatchObject({
    version: 2,
    deadlineAt: started.attempt.deadlineAt,
    answeredCount: 1,
    });
    expect(resumedBody.items[0]).toMatchObject({
    selectedOptionKey: "A",
    revisionId: started.items[0]?.revisionId,
    });
    expect(resumedBody).not.toHaveProperty("correctOptionKey");

    const submitInput = {
    expectedVersion: 2,
    requestId: crypto.randomUUID(),
    };
    const submitPath = `/mocks/${started.attempt.id}/submit`;
    expect((await request(learner,submitPath,{method:"POST",body:submitInput})).status).toBe(409);
    const finalResponses = await Promise.all([
    request(secondSession, submitPath, { method: "POST", body: submitInput }),
    request(secondSession, submitPath, { method: "POST", body: submitInput }),
    ]);
    expect(finalResponses.map((response) => response.status)).toEqual([200, 200]);
    for (const response of finalResponses) assertPrivate(response);
    const finalized = await finalResponses[0]!.json();
    expect(finalized.attempt).toMatchObject({
    state: "completed",
    completionReason: "learner_submitted",
    version: 3,
    correctCount: 1,
    });
    expect(finalized.items[0]).toMatchObject({
    selectedOptionKey: "A",
    correctOptionKey: "A",
    isCorrect: true,
    });
    expect(finalized.items[0]?.options[0]).toHaveProperty("explanation");

    const retry = await request(secondSession, submitPath, {
    method: "POST",
    body: { expectedVersion: 2, requestId: crypto.randomUUID() },
    });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({
    attempt: {
      id: started.attempt.id,
      state: "completed",
      completionReason: "learner_submitted",
      correctCount: 1,
    },
    });
    expect(
    await database
      .prepare(
        "SELECT COUNT(*) AS count FROM timed_mock_attempts WHERE id = ? AND state = 'completed'",
      )
      .bind(started.attempt.id)
      .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });
    const snapshot = await database
    .prepare(
      "SELECT position, question_revision_id FROM timed_mock_items WHERE attempt_id = ? ORDER BY position",
    )
    .bind(started.attempt.id)
    .all<{ position: number; question_revision_id: string }>();
    expect(snapshot.results.map((item) => item.position)).toEqual(
      Array.from({ length: 10 }, (_, position) => position),
    );
    expect(snapshot.results).toHaveLength(10);
    expect(snapshot.results.every((item) =>
      questions.some((question) => question.revisionId === item.question_revision_id),
    )).toBe(true);

    const otherLearner = await createLearner(scope.certificationId);
    const hiddenFromOtherUser = await request(
    otherLearner,
    `/mocks/${started.attempt.id}`,
    );
    expect(hiddenFromOtherUser.status).toBe(404);
    assertPrivate(hiddenFromOtherUser);
  });

  it("enforces the deadline boundary and finalizes from acknowledged answers", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const started = await createTimedMock(learner, scope);
    expect(started.response.status).toBe(201);
    const attemptId = started.body.attempt.id;
    const answerPath = `/mocks/${attemptId}/answers`;

    vi.useFakeTimers();
    try {
    vi.setSystemTime(started.body.attempt.deadlineAt - 1000);
    const beforeDeadline = await request(learner, answerPath, {
      method: "POST",
      body: {
        expectedVersion: 1,
        requestId: crypto.randomUUID(),
        position: 0,
        selectedOptionKey: "A",
      },
    });
    expect(
      beforeDeadline.status,
      JSON.stringify(await beforeDeadline.clone().json()),
    ).toBe(200);

    vi.setSystemTime(started.body.attempt.deadlineAt);
    const atDeadline = await request(learner, answerPath, {
      method: "POST",
      body: {
        expectedVersion: 2,
        requestId: crypto.randomUUID(),
        position: 1,
        selectedOptionKey: "A",
      },
    });
    assertPrivate(atDeadline);
    expect(atDeadline.status).toBe(409);
    expect(await atDeadline.json()).toMatchObject({
      error: { code: "deadline_reached" },
    });

    const finalResponse = await request(learner, `/mocks/${attemptId}`);
    expect(finalResponse.status).toBe(200);
    const finalBody = await finalResponse.json();
    expect(finalBody.attempt).toMatchObject({
      state: "completed",
      completionReason: "timed_out",
      correctCount: 1,
    });
    expect(finalBody.items[0]).toMatchObject({
      selectedOptionKey: "A",
      correctOptionKey: "A",
      isCorrect: true,
    });
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM timed_mock_answers WHERE attempt_id = ?")
        .bind(attemptId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });
    } finally {
    vi.useRealTimers();
    }
  });

  it("keeps Standard-grant expiry distinct from the running mock deadline", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const started = await createTimedMock(learner, scope);
    expect(started.response.status).toBe(201);
    const attemptId = started.body.attempt.id;
    await replaceGrantExpiry(
      database,
      learner.userId,
      started.body.attempt.deadlineAt - 1000,
      scope.certificationId,
    );

    vi.useFakeTimers();
    try {
    vi.setSystemTime(started.body.attempt.deadlineAt - 500);
    const expiredAccess = await request(learner, `/mocks/${attemptId}`);
    assertPrivate(expiredAccess);
    expect(expiredAccess.status).toBe(403);

    await replaceGrantExpiry(
      database,
      learner.userId,
      started.body.attempt.deadlineAt + 60_000,
      scope.certificationId,
    );
    const stillRunning = await request(learner, `/mocks/${attemptId}`);
    expect(stillRunning.status).toBe(200);
    expect((await stillRunning.json()).attempt).toMatchObject({
      state: "in_progress",
      deadlineAt: started.body.attempt.deadlineAt,
    });

    vi.setSystemTime(started.body.attempt.deadlineAt);
    const afterDeadline = await request(learner, `/mocks/${attemptId}`);
    expect(afterDeadline.status).toBe(200);
    expect(await afterDeadline.json()).toMatchObject({
      attempt: { state: "completed", completionReason: "timed_out" },
    });
    } finally {
    vi.useRealTimers();
    }
  });

  it("requires Standard for the requested certification even with a valid learner session", async () => {
    const entitled = await createContentScope(database);
    const other = await createContentScope(database);
    await publishTimedMockQuestions(entitled);
    await publishTimedMockQuestions(other);
    const learner = await createLearner(entitled.certificationId);
    const denied = await request(learner, "/mocks", {
      method: "POST",
      body: {
        certificationId: other.certificationId,
        examVersionId: other.examVersionId,
        requestId: crypto.randomUUID(),
      },
    });
    assertPrivate(denied);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { code: "access_required" } });
    expect((await createTimedMock(learner, entitled)).response.status).toBe(201);
  });

  it("allows only completed mock review during Standard grace", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const expiresAt = Date.now() + 5_000;
    const learner = await createLearner(scope.certificationId, {
      expiresAt: expiresAt + graceWindowMs + 60_000,
    });
    vi.useFakeTimers();
    try {
      vi.setSystemTime(expiresAt - 5_000);
      await replaceGrantExpiry(database, learner.userId, expiresAt);
      const started = await createTimedMock(learner, scope);
      expect(started.response.status).toBe(201);
      const attemptId = started.body.attempt.id;
      const path = `/mocks/${attemptId}`;
      const submit = {
        method: "POST",
        body: { expectedVersion: 2, requestId: crypto.randomUUID() },
      };
      const answered = await request(learner, path + "/answers", {
        method: "POST",
        body: {
          expectedVersion: 1,
          requestId: crypto.randomUUID(),
          position: 0,
          selectedOptionKey: "A",
        },
      });
      expect(answered.status).toBe(200);
      const submitted = await request(learner, path + "/submit", submit);
      expect(submitted.status).toBe(200);
      const result = await submitted.json();
      expect(result.items).toHaveLength(10);

      vi.setSystemTime(expiresAt);
      expect(await (await request(learner, "/scopes")).json()).toMatchObject({items:[]});
      const review = await request(learner, path);
      assertPrivate(review);
      expect(review.status).toBe(200);
      expect(await review.json()).toMatchObject({
        attempt: result.attempt,
        items: [result.items[0]],
      });
      const history = "/mocks?" + new URLSearchParams({
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
      });
      const list = await request(learner, history);
      expect(list.status).toBe(200);
      expect(await list.json()).toEqual({ items: [result.attempt] });
      const start = await request(learner, "/mocks", {
        method: "POST",
        body: {
          certificationId: scope.certificationId,
          examVersionId: scope.examVersionId,
          requestId: crypto.randomUUID(),
        },
      });
      expect(start.status).toBe(403);
      expect((await request(learner, path + "/submit", submit)).status).toBe(403);

      vi.setSystemTime(expiresAt + graceWindowMs - 1);
      // Returning two weeks later requires a fresh session and study lease.
      expect((await request(learner, path)).status).toBe(409);
      const returning = {...learner, ...await createTestSessionCredentials(database,learner.userId,{now:Date.now()})};
      expect((await request(returning, "/devices", {method:"POST",body:{action:"claim"}})).status).toBe(200);
      expect((await request(returning, path)).status).toBe(200);
      expect((await request(returning, history)).status).toBe(200);
      vi.setSystemTime(expiresAt + graceWindowMs);
      expect((await request(returning, path)).status).toBe(403);
      expect((await request(returning, history)).status).toBe(403);
      expect(await (await request(returning, "/dashboard")).json()).toMatchObject({ groups: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses only the server profile and rejects an exam with too few published questions", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope, 9);
    const learner = await createLearner(scope.certificationId);
    const forgedProfile = await request(learner, "/mocks", {
    method: "POST",
    body: {
      certificationId: scope.certificationId,
      examVersionId: scope.examVersionId,
      durationSeconds: 60,
      questionCount: 1,
      requestId: crypto.randomUUID(),
    },
    });
    expect(forgedProfile.status).toBe(400);
    assertPrivate(forgedProfile);

    const insufficient = await createTimedMock(learner, scope);
    expect(insufficient.response.status).toBe(409);
    assertPrivate(insufficient.response);
    expect(insufficient.body).toMatchObject({
    error: { code: "insufficient_questions" },
    });
    expect(
    await database
      .prepare("SELECT COUNT(*) AS count FROM timed_mock_attempts WHERE user_id = ?")
      .bind(learner.userId)
      .first<{ count: number }>(),
    ).toMatchObject({ count: 0 });

    const otherScope = await createContentScope(database);
    const crossExam = await request(learner, "/mocks", {
    method: "POST",
    body: {
      certificationId: otherScope.certificationId,
      examVersionId: otherScope.examVersionId,
      requestId: crypto.randomUUID(),
    },
    });
    expect(crossExam.status).toBe(403);
    assertPrivate(crossExam);
  });

  it("records one readiness snapshot when a mock completes", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const started = await createTimedMock(learner, scope);
    expect(started.response.status).toBe(201);

    const answered = await request(
      learner,
      `/mocks/${started.body.attempt.id}/answers`,
      {
        method: "POST",
        body: {
          expectedVersion: 1,
          requestId: crypto.randomUUID(),
          position: 0,
          selectedOptionKey: "A",
        },
      },
    );
    expect(answered.status).toBe(200);

    const submitted = await request(
      learner,
      `/mocks/${started.body.attempt.id}/submit`,
      {
        method: "POST",
        body: {
          expectedVersion: 2,
          requestId: crypto.randomUUID(),
        },
      },
    );
    expect(submitted.status).toBe(200);

    const snapshot = await database
      .prepare(
        `SELECT band, score, is_ready, mocks_count, questions_count,
                basis_json, source_attempt_id, formula_version
         FROM readiness_snapshots WHERE user_id = ?`,
      )
      .bind(learner.userId)
      .all<{
        band: string;
        score: number;
        is_ready: number;
        mocks_count: number;
        questions_count: number;
        basis_json: string;
        source_attempt_id: string;
        formula_version: string;
      }>();
    const {readStudentProgress} = await import("../src/security/student-progress.ts");
    const progress = await readStudentProgress(database, learner.userId, Date.now(), scope.examVersionId, []);
    expect(progress.summary).toMatchObject({
      completed: 1, assigned: 10, answered: 1, correct: 1,
      attempts: [{kind:"Timed mock", score:10}],
      domains: [{answered:1, correct:1, uniqueQuestions:1, firstCorrect:1}],
      readiness: {mocks:1},
    });
    expect(snapshot.results).toHaveLength(1);
    expect(snapshot.results[0]).toMatchObject({
      mocks_count: 1,
      questions_count: 10,
      source_attempt_id: started.body.attempt.id,
      formula_version: "v1",
    });
    expect(JSON.parse(snapshot.results[0]!.basis_json)).toEqual({
      mocks: 1,
      questions: 10,
      blueprintWeighted: true,
    });
  });

  it("does not append a second snapshot for the same mock", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const started = await createTimedMock(learner, scope);
    const attemptId = started.body.attempt.id;

    await request(learner, `/mocks/${attemptId}/submit`, {
      method: "POST",
      body: { expectedVersion: 1, requestId: crypto.randomUUID() },
    });
    await request(learner, `/mocks/${attemptId}`);
    await request(learner, `/mocks/${attemptId}`);

    expect(
      await database
        .prepare(
          "SELECT COUNT(*) AS count FROM readiness_snapshots WHERE user_id = ?",
        )
        .bind(learner.userId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 1 });
  });

  it("keeps readiness snapshots append-only", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const started = await createTimedMock(learner, scope);
    await request(learner, `/mocks/${started.body.attempt.id}/submit`, {
      method: "POST",
      body: { expectedVersion: 1, requestId: crypto.randomUUID() },
    });

    await expect(
      database.prepare("UPDATE readiness_snapshots SET score = 100").run(),
    ).rejects.toThrow(/append-only/);
    await expect(
      database.prepare("DELETE FROM readiness_snapshots").run(),
    ).rejects.toThrow(/append-only/);
  });

  it("surfaces stored readiness on the dashboard without recomputing it", async () => {
    const scope = await createContentScope(database);
    await publishTimedMockQuestions(scope);
    const learner = await createLearner(scope.certificationId);
    const snapshotCount = () =>
      database
        .prepare(
          "SELECT COUNT(*) AS count FROM readiness_snapshots WHERE user_id = ?",
        )
        .bind(learner.userId)
        .first<{ count: number }>();

    const beforeMock = await (await request(learner, "/dashboard")).json() as {
      groups: Array<{ readiness: unknown; access: { state: string } }>;
    };
    expect(beforeMock.groups[0]).toMatchObject({
      readiness: null,
      access: { state: "active" },
    });

    const started = await createTimedMock(learner, scope);
    await request(learner, `/mocks/${started.body.attempt.id}/submit`, {
      method: "POST",
      body: { expectedVersion: 1, requestId: crypto.randomUUID() },
    });
    expect(await snapshotCount()).toMatchObject({ count: 1 });

    const dashboard = await (await request(learner, "/dashboard")).json() as {
      groups: Array<{
        readiness: {
          band: string;
          score: number;
          isReady: boolean;
          isCurrent: boolean;
          basis: { mocks: number; questions: number };
          proPrompt: boolean;
        } | null;
      }>;
    };
    expect(dashboard.groups[0]?.readiness).toMatchObject({
      isReady: false,
      isCurrent: true,
      basis: { mocks: 1, questions: 10 },
      proPrompt: false,
    });
    expect(dashboard.groups[0]?.readiness?.band).toMatch(/low|medium|ready/);

    // Reading the dashboard must not add evidence of its own.
    expect(await snapshotCount()).toMatchObject({ count: 1 });
  });

  it("separates high mock scores, promotion and the remaining Standard term", async () => {
    const scope = await createContentScope(database);
    // Even a perfect first mock covers less than 75% of this bank.
    await publishTimedMockQuestions(scope, 14);
    const learner = await createLearner(scope.certificationId);
    const dashboard = async () => {
      const response = await request(learner, "/dashboard");
      expect(response.status).toBe(200);
      return (await response.json()).groups[0].readiness;
    };
    const complete = async (correct: number) => {
      const { body: { attempt } } = await createTimedMock(learner, scope);
      const path = `/mocks/${attempt.id}`;
      let expectedVersion = attempt.version;
      for (let position = 0; position < 10; position++) {
        const answer = await request(learner, path + "/answers", {
          method: "POST",
          body: {
            expectedVersion, position, requestId: crypto.randomUUID(),
            selectedOptionKey: position < correct ? "A" : "B",
          },
        });
        expect(answer.status).toBe(200);
        expectedVersion = (await answer.json()).attempt.version;
      }
      const result = await request(learner, path + "/submit", {
        method: "POST",
        body: { expectedVersion, requestId: crypto.randomUUID() },
      });
      expect(result.status).toBe(200);
    };
    await complete(8);
    expect(await dashboard()).toMatchObject({
      score: 80, band: "ready", isReady: false, proPrompt: false,
      basis: { mocks: 1, questions: 10 },
    });
    await complete(10);
    const ready = {
      score: 90, band: "ready", isReady: true, isCurrent: true,
      basis: { mocks: 2, questions: 20 },
    };
    expect(await dashboard()).toMatchObject({ ...ready, proPrompt: false });
    // Content fixtures use a fixed clock. Match the dashboard's live clock for this staff action.
    const now = Date.now();
    const { tokenDigest } = await createTestSessionCredentials(database, scope.userId, {
      now, mfaMethod: "totp",
    });
    const enabled = await recordProEnablement(database, {
      actor: { tokenDigest, userId: scope.userId },
      certificationId: scope.certificationId,
      mutation: {
        enabled: true, reason: "Synthetic readiness test",
        operationId: `fixture-enablement:${crypto.randomUUID()}`, now,
      },
      policy: contentMfaPolicy,
    });
    expect(enabled).toMatchObject({ ok: true });
    // Existing Standard access lasts only an hour.
    expect(await dashboard()).toMatchObject({ ...ready, proPrompt: false });
    await replaceGrantExpiry(database, learner.userId, Date.now() + 180 * 86_400_000, scope.certificationId);
    expect(await dashboard()).toMatchObject({ ...ready, proPrompt: true });
  }, 30_000);

  it("never records readiness from practice alone", async () => {    const scope = await createContentScope(database);
    await publishQuestion(scope, `readiness-practice-${crypto.randomUUID()}`);
    const learner = await createLearner(scope.certificationId);
    const practice = await createPractice(learner, scope, 1);
    expect(practice.response.status).toBe(201);
    await request(learner, `/attempts/${practice.body.attempt.id}/answers`, {
      method: "POST",
      body: {
        expectedVersion: 1,
        requestId: crypto.randomUUID(),
        selectedOptionKey: "A",
      },
    });

    expect(
      await database
        .prepare(
          "SELECT COUNT(*) AS count FROM readiness_snapshots WHERE user_id = ?",
        )
        .bind(learner.userId)
        .first<{ count: number }>(),
    ).toMatchObject({ count: 0 });
  });
});

it("activates Standard exactly once for a verified buyer through the Stripe test webhook", async () => {
  const scope = await createContentScope(database);
  await publishTimedMockQuestions(scope);
  const { certificationId, examVersionId, domainId } = scope;
  const base = "https://127.0.0.1:8787";
  const bindings = {
    DB: database, PUBLIC_SITE_ORIGIN: base, CSRF_HMAC_SECRET: secret,
    LOCAL_LEARNER_AUTH_ENABLED: "true", LOCAL_TEST_MAIL_ENABLED: "true",
    LOCAL_AUTH_RATE_LIMIT_HMAC_SECRET: crypto.randomUUID(),
    COMMERCE_ENABLED: "true", PAYMENT_PROVIDER: "stripe-test",
    STRIPE_TEST_KEY: "sk_test_" + "x".repeat(32),
    COMMERCE_WEBHOOK_SECRET: "whsec_" + "y".repeat(32),
  };
  let cookie = "", csrfToken = "";
  const call = (path: string, data?: unknown) => api.fetch(new Request(base + "/api/" + path, {
    method: data ? "POST" : "GET",
    headers: { Origin: base, Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(data),
  }), bindings);
  const email = crypto.randomUUID() + "@example.test";
  const password = crypto.randomUUID() + "A!8";
  expect((await call("auth/local/register", { email })).status).toBe(202);
  const inbox = await (await call("auth/local/test-inbox?email=" + encodeURIComponent(email))).json() as { messages: { link: string }[] };
  const token = new URLSearchParams(new URL(inbox.messages[0]!.link).hash.slice(1)).get("token");
  expect((await call("auth/local/verify-email", { token, password })).status).toBe(200);
  const login = await call("auth/local/sign-in", { email, password });
  expect(login.status).toBe(200);
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  csrfToken = (await (await call("practice/csrf")).json() as { csrfToken: string }).csrfToken;
  const practice = () => call("practice/attempts", { certificationId, examVersionId, domainId, questionCount: 1, requestId: crypto.randomUUID() });
  const mock = () => call("practice/mocks", { certificationId, examVersionId, requestId: crypto.randomUUID() });
  const order = { certificationId, sku: "standard-3m", clientCheckoutKey: crypto.randomUUID() };
  const session = { id: "cs_test_" + crypto.randomUUID().replaceAll("-", ""), object: "checkout.session",
    livemode: false, mode: "payment", currency: "usd", amount_total: 5900,
    client_reference_id: "", expires_at: 0, url: "https://checkout.stripe.com/c/pay/synthetic" };
  const transport = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const form = new URLSearchParams(String(init?.body));
    session.client_reference_id = form.get("client_reference_id")!;
    session.expires_at = Number(form.get("expires_at"));
    return Response.json(session);
  });
  try {
    expect((await call("commerce/checkouts", order)).status).toBe(201);
    expect((await call("commerce/checkouts", order)).status).toBe(200);
    expect(transport).toHaveBeenCalledTimes(1);
  } finally { transport.mockRestore(); }
  const deliver = async (payment: string) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ id: "evt_" + payment, type: "checkout.session.completed",
      created: timestamp, livemode: false, data: { object: { ...session, status: "complete", payment_status: payment } } });
    const bytes = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", bytes.encode(bindings.COMMERCE_WEBHOOK_SECRET),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(timestamp + "." + body));
    const hex = Array.from(new Uint8Array(mac), b => b.toString(16).padStart(2, "0")).join("");
    return api.fetch(new Request(base + "/api/commerce/webhooks/stripe-test", {
      method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": "t=" + timestamp + ",v1=" + hex }, body,
    }), bindings);
  };
  expect((await deliver("unpaid")).status).toBeGreaterThanOrEqual(400);
  expect((await practice()).status).toBe(403);
  expect((await mock()).status).toBe(403);
  expect((await deliver("paid")).status).toBe(200);
  const firstPractice = await practice();
  expect(firstPractice.status).toBe(201);
  const saved = await firstPractice.json() as {attempt:{id:string}};
  expect(await (await deliver("paid")).json()).toMatchObject({ duplicate: true });
  expect(await (await call("practice/attempts/" + saved.attempt.id)).json()).toMatchObject({
    attempt:{id:saved.attempt.id, state:"in_progress", version:1},
  });
  expect(await database.prepare("SELECT count(*) AS grants FROM learner_access_grants WHERE certification_id=? AND feature='standard'")
    .bind(certificationId).first()).toEqual({grants:1});
  expect((await mock()).status).toBe(201);
  expect(await (await call("practice/dashboard")).json()).toMatchObject({ groups: [{ certificationId }] });
  const other = await createTestIdentity(database);
  const credentials = await createTestSessionCredentials(database, other.userId);
  cookie = "certpath_session=" + credentials.rawToken;
  csrfToken = (await (await call("practice/csrf")).json() as { csrfToken: string }).csrfToken;
  expect((await practice()).status).toBe(403);
  expect((await mock()).status).toBe(403);
}, 30000);

it("requires both grants and locks adaptive answers, deadlines and reports", async () => {
  const scope = await createContentScope(database);
  const learner = await createLearner(scope.certificationId);
  const runId = crypto.randomUUID();
  const base = { certificationId:scope.certificationId, examVersionId:scope.examVersionId, runId };
  let current = learner;
  const history = () => request(current, "/adaptive", { method: "POST", body: {
    certificationId: scope.certificationId, examVersionId: scope.examVersionId, action: "list",
  }});
  expect((await history()).status).toBe(403);
  const send = (action:string, extra:object={}) => request(current,"/adaptive",{method:"POST",body:{...base,action,...extra}});
  expect((await send("start")).status).toBe(403);
  const grant = crypto.randomUUID();
  const now = Date.now();
  await database.prepare("INSERT INTO learner_access_grants(id,user_id,certification_id,feature,starts_at,expires_at,created_at) VALUES(?,?,?,'pro',?,?,?)").bind(grant,learner.userId,scope.certificationId,now-100,now+3000000,now).run();
  expect((await send("start")).status).toBe(409);
  for(let i=0;i<10;i++) await publishQuestion(scope,"adaptive-"+i,i%3===0?"medium":i%3===1?"hard":"easy");
  const start = await send("start");
  expect(start.status).toBe(200);
  const first = await start.json();
  expect(first).toMatchObject({state:"active",position:0});
  expect(JSON.stringify(first)).not.toMatch(/explanation|correct|right|difficulty/);
  expect((await send("start",{runId:crypto.randomUUID()})).status).toBe(409);
  expect((await send("answer",{position:0,key:"wrong-key"})).status).toBe(400);
  const answer=(position:number,key="A")=>send("answer",{position,key});
  expect(await (await answer(0)).json()).toMatchObject({position:1});
  expect(await (await answer(0)).json()).toMatchObject({position:1});
  expect((await answer(0,"B")).status).toBe(409);
  const before = await history();
  assertPrivate(before);
  const snapshot = await before.json() as {runs: {started:number; deadline:number}[]};
  expect(snapshot.runs).toMatchObject([{id:runId, answered:1, complete:false}]);
  expect(snapshot.runs[0]!.deadline - snapshot.runs[0]!.started).toBe(900000);
  expect(JSON.stringify(snapshot)).not.toMatch(/stem|correct|explanation|chosen/);
  const credentials = await createTestSessionCredentials(database, learner.userId, {
    now: Date.now(), expiresAt: Date.now() + 3600000,
  });
  current = {...learner, rawToken:credentials.rawToken, tokenDigest:credentials.tokenDigest};
  expect((await send("view")).status).toBe(409);
  const source = await (await request(current,"/devices")).json() as {lease:string};
  expect((await request(current, "/devices", {
    method:"POST", body:{action:"transfer", lease:source.lease},
  })).status).toBe(200);
  expect(await (await history()).json()).toEqual(snapshot);
  expect(await (await send("view")).json()).toMatchObject({state:"active", id:runId, position:1});
  expect((await request(learner, "/adaptive", {
    method:"POST", body:{...base, action:"answer", position:1, key:"A"},
  })).status).toBe(409);
  for(let i=1;i<10;i++)expect((await answer(i,i===1?"B":"A")).status).toBe(200);
  const result=await (await send("view")).json() as {items:{difficulty:string; chosen:string; correct:string}[]};
  expect(result.items.filter(item => item.chosen === item.correct)).toHaveLength(9);
  expect(await (await history()).json()).toMatchObject({
    runs:[{id:runId, complete:true, answered:10, deadline:snapshot.runs[0]!.deadline}],
  });
  expect(result.items.map(x=>x.difficulty).slice(0,3)).toEqual(["medium","hard","medium"]);
  expect(result.items).toHaveLength(10);
  const saved=await database.prepare("SELECT answers FROM adaptive_runs WHERE id=?").bind(runId).first<{answers:string}>();
  expect(new Set(JSON.parse(saved!.answers).map((a:{revision:string})=>a.revision)).size).toBe(10);
  const second=crypto.randomUUID();
  expect((await send("start",{runId:second})).status).toBe(200);
  await database.prepare("UPDATE adaptive_runs SET started=1,deadline=2 WHERE id=?").bind(second).run();
  expect(await (await send("answer",{runId:second,position:0,key:"A"})).json()).toMatchObject({state:"complete",timedOut:true,items:[]});
},30000);

it("rotates domains and prefers less exposed questions at equal difficulty", () => {
  const pool = ["a","b","b","a"].map((domain,i) => ({
    domain, title:domain, question:String(i), revision:String(i),
    difficulty:domain==="a"?"medium":"hard", exposures:i===1?1:0,
  }));
  const first = {revision:"0",key:"A",right:true};
  expect(selectAdaptive(pool,[first])?.revision).toBe("2");
  expect(selectAdaptive(pool,[first,{...first,revision:"2",right:false}])?.revision).toBe("3");
});

it("pins full exam settings, checks access and scores unanswered items on expiry",async()=>{
 const scope=await createContentScope(database)
 const {certificationId,examVersionId}=scope
 const learner=await createLearner(certificationId)
 const runId=crypto.randomUUID()
 const send=(action:string,extra:object={})=>request(learner,"/engine",{method:"POST",body:{certificationId,examVersionId,mode:"fixed",action,runId,...extra}})
 expect((await send("start")).status).toBe(409)
 const profile=(revision:number,enabled:boolean)=>database.prepare("INSERT INTO exam_engine_profiles VALUES(?,?,?,?,?,?,?)").bind(certificationId,examVersionId,revision,JSON.stringify({revision,enabled,adaptive:true,weighted:true,review:true,backtrack:true,count:2,minutes:30,benchmark:70,readiness:80,attempts:2}),crypto.randomUUID(),learner.userId,Date.now()).run()
 await profile(1,true)
 expect((await send("start",{mode:"adaptive"})).status).toBe(403)
 await database.prepare("INSERT INTO exam_blueprint_revisions VALUES(?,?,'plan',?,1,?,?,?,?)").bind(certificationId,examVersionId,examVersionId,JSON.stringify({weights:[{domainId:scope.domainId,points:10000}]}),crypto.randomUUID(),learner.userId,Date.now()).run()
 await publishQuestion(scope,"engine-a")
 expect((await send("start")).status).toBe(409)
 await publishQuestion(scope,"engine-b")
 const first=await (await send("start")).json()
 expect(first).toMatchObject({state:"active",position:0})
 expect(JSON.stringify(first)).not.toMatch(/explanation|correct|right|difficulty/)
 await profile(2,false)
 const answer={position:1,key:"A",stamp:0}
 expect(await (await send("answer",answer)).json()).toMatchObject({answered:1,stamp:1,settings:{revision:1}})
 expect((await send("answer",answer)).status).toBe(409)
 await database.prepare("UPDATE exam_engine_runs SET started=1,deadline=2 WHERE id=?").bind(runId).run()
 expect(await (await send("view")).json()).toMatchObject({state:"complete",expired:true,score:50,answered:1})
 const {readStudentProgress} = await import("../src/security/student-progress.ts")
 const progress = await readStudentProgress(database,learner.userId,Date.now(),examVersionId,[])
 expect(progress.summary).toMatchObject({
   completed:1, answered:1, assigned:2, correct:1,
   attempts:[{kind:"Fixed exam",score:50}],
   domains:[{answered:1,correct:1,uniqueQuestions:1}],
 })
 const revision = await database.prepare("SELECT json_extract(data,'$.sequence[1]') AS id FROM exam_engine_runs WHERE id=?")
   .bind(runId).first<{id:string}>()
 const later = Date.now()+10000
 await database.prepare("INSERT INTO adaptive_runs(id,user_id,certification_id,exam_version_id,started,deadline,pool,answers,finished) VALUES(?,?,?,?,?,?,?,?,?)")
   .bind(crypto.randomUUID(),learner.userId,certificationId,examVersionId,later,later+10000,"[]",
     JSON.stringify([{revision:revision!.id,key:"B",right:false}]),later+1000).run()
 const repeated = await readStudentProgress(database,learner.userId,later+2000,examVersionId,[])
 expect(repeated.summary?.domains).toMatchObject([{answered:2,correct:1,uniqueQuestions:1,firstCorrect:1}])
})

it("adapts full exams, locks the sequence and respects score-only review",async()=>{
const scope=await createContentScope(database)
const {certificationId,examVersionId}=scope
const learner=await createLearner(certificationId)
const now=Date.now()
await database.prepare("INSERT INTO learner_access_grants(id,user_id,certification_id,feature,starts_at,expires_at,created_at) VALUES(?,?,?,'pro',?,?,?)").bind(crypto.randomUUID(),learner.userId,certificationId,now-100,now+3000000,now).run()
await database.prepare("INSERT INTO exam_engine_profiles VALUES(?,?,?,?,?,?,?)").bind(certificationId,examVersionId,1,JSON.stringify({revision:1,enabled:true,adaptive:true,weighted:false,review:false,backtrack:true,count:2,minutes:30,benchmark:70,readiness:80,attempts:2}),crypto.randomUUID(),learner.userId,now).run()
await publishQuestion(scope,"engine-hard","hard")
await publishQuestion(scope,"engine-medium","medium")
await publishQuestion(scope,"engine-easy","easy")
const runId=crypto.randomUUID()
const send=(action:string,extra:object={})=>request(learner,"/engine",{method:"POST",body:{certificationId,examVersionId,mode:"adaptive",action,runId,...extra}})
expect(await (await send("start")).json()).toMatchObject({state:"active",position:0})
expect((await send("answer",{stamp:0,position:1,key:"A"})).status).toBe(409)
expect(await (await send("answer",{stamp:0,position:0,key:"A"})).json()).toMatchObject({position:1})
expect(await (await send("view",{position:0})).json()).toMatchObject({position:1})
const row=await database.prepare("SELECT difficulty FROM question_revisions WHERE id=(SELECT json_extract(data,'$.sequence[1]') FROM exam_engine_runs WHERE id=?)").bind(runId).first<{difficulty:string}>()
expect(row?.difficulty).toBe("hard")
expect(await (await send("answer",{stamp:1,position:1,key:"A"})).json()).toMatchObject({state:"complete",score:100,item:null})
})

import {previewEngine,saveEngine,readEngine,saveBlueprint} from "../src/security/blueprints.ts"
import {launchChecks} from "@certpath/contracts"
it("rehearses both exam modes without learner writes and rejects stale launches",async()=>{
const scope=await createContentScope(database)
const s={cert:scope.certificationId,version:scope.examVersionId,actor:scope.userId,token:scope.tokenDigest,now:contentOperation("preview").now,policy:contentMfaPolicy}
const settings={revision:0,count:2,minutes:60,weighted:true,adaptive:true,enabled:true,backtrack:true,review:true,benchmark:70,readiness:80,attempts:2}
const request={settings,accuracy:100,blueprintRevision:1}
const weights=[{domainId:scope.domainId,points:10000}]
expect(await saveBlueprint(database,s,{kind:"plan",revision:0,weights,target:10})).toBe(true)
await publishQuestion(scope,"preview-medium","medium")
expect(await previewEngine(database,s,request)).toBeNull()
await publishQuestion(scope,"preview-hard","hard")
await publishQuestion(scope,"preview-easy","easy")
const report=await previewEngine(database,s,request)
expect(report?.runs.map(r=>r.mode)).toEqual(["fixed","adaptive"])
expect(report?.runs[1]?.sequence.map(q=>q.difficulty)).toEqual(["medium","hard"])
expect((await previewEngine(database,s,{...request,accuracy:0}))?.runs[1]?.sequence.map(q=>q.difficulty)).toEqual(["medium","easy"])
expect(await database.prepare("SELECT count(*) n FROM exam_engine_runs WHERE version_id=?").bind(s.version).first()).toEqual({n:0})
expect((await readEngine(database,s)).revision).toBe(0)
expect(await saveEngine(database,s,settings)).toBe(false)
const activation={confirmed:true as const,blueprintRevision:1}
expect(await saveBlueprint(database,s,{kind:"plan",revision:1,weights,target:12})).toBe(true)
expect(await saveEngine(database,s,{...settings,activation})).toBe(false)
expect(await saveEngine(database,s,{...settings,activation:{...activation,blueprintRevision:2}})).toBe(true)
expect(await readEngine(database,s)).toEqual({...settings,revision:1})
expect(await saveEngine(database,s,{...settings,enabled:false,revision:1})).toBe(true)
})
it("flags blueprint membership, domain shortfalls and difficulty gaps separately",()=>{
const settings={revision:0,count:10,minutes:60,weighted:true,adaptive:true,enabled:false,backtrack:true,review:true,benchmark:70,readiness:80,attempts:2}
const d={itemId:"a",title:"A",published:3,easy:3,medium:0,hard:0}
const domains=[d,{...d,itemId:"b",title:"B",published:20}]
const weights=[{domainId:"a",points:5000},{domainId:"b",points:5000}]
const checks=launchChecks(settings,domains,weights)
expect(checks.blockers).toEqual(["A needs 2 more published questions."])
expect(checks.warnings).toHaveLength(2)
expect(launchChecks(settings,domains,[]).valid).toBe(false)
expect(launchChecks({...settings,weighted:false},domains,[]).blockers).toEqual([])
})

import {adminSales,publishSales,shop,trial,open as isSelling,sells} from "../src/commerce/sales.ts"
it("publishes certification-specific offers, rejects stale edits and caps one trial without paid access",async()=>{
 const scope=await createContentScope(database)
 const a={actor:scope.userId,token:scope.tokenDigest,policy:contentMfaPolicy,now:contentOperation("commercial").now}
 const cert=scope.certificationId
 const draft=await adminSales(database,cert)
 expect(draft.enabled).toBe(false)
 expect((await adminSales(database,cert,cert)).enabled).toBe(true)
 const sales={...draft,enabled:true,premium:true,premiumCents:7700,opens:a.now+100,closes:a.now+999999999,trialVersion:scope.examVersionId,samples:1,trialDays:1,standard:draft.standard.map((p,i)=>({...p,enabled:i===0,cents:2000,discount:10}))}
 expect(await publishSales(database,cert,sales,a)).toBe(false)
 await publishQuestion(scope,"sample-test")
 expect(await publishSales(database,cert,sales,a)).toBe(true)
 expect(await publishSales(database,cert,sales,a)).toBe(false)
 const saved=await adminSales(database,cert)
 expect(saved.standard[0]?.cents).toBe(2000)
 expect(isSelling(saved,a.now)).toBe(false)
 expect(isSelling(saved,sales.closes)).toBe(false)
 expect(sells(saved,"standard-6m")).toBe(false)
 expect(sells(saved,"pro-3m")).toBe(true)
 expect((await shop(database,undefined,sales.opens)).items.some(x=>x.id===cert)).toBe(true)
 const learner=await createTestIdentity(database)
 const sample=await trial(database,learner.userId,cert,0,sales.opens)
 expect(sample?.count).toBe(1)
 expect(await trial(database,learner.userId,cert,0,sales.opens+10)).toEqual(sample)
 expect(await trial(database,learner.userId,cert,1,sales.opens+10)).toBeNull()
 expect(await trial(database,learner.userId,cert,0,sales.opens+86400000)).toBeNull()
 expect(await database.prepare("SELECT count(*) n FROM learner_access_grants WHERE user_id=?").bind(learner.userId).first()).toEqual({n:0})
})

it("serialises competing study claims, rejects stale transfers and enforces two browser slots",async()=>{
 const scope=await createContentScope(database);
 const a=await createLearner(scope.certificationId);
 const login=async()=>({...a,...await createTestSessionCredentials(database,a.userId,{now:Date.now(),expiresAt:Date.now()+3600000})});
 const b=await login(),c=await login();
 const act=(l:Learner,body:object)=>request(l,"/devices",{method:"POST",body});
 const state=async(l:Learner)=>await (await request(l,"/devices")).json() as import("@certpath/contracts").StudyDeviceState;
 expect((await request(a,"/devices",{method:"POST",body:{action:"claim"},csrf:false})).status).toBe(400);
 await request(b,"/dashboard");
 expect((await state(b)).devices).toHaveLength(0);
 const claims=await Promise.all([act(a,{action:"claim"}),act(b,{action:"claim"})]);
 expect(claims.map(r=>r.status).sort()).toEqual([200,409]);
 const [winner,other]=claims[0]!.ok?[a,b]:[b,a];
 const original=await state(winner);
 expect(original.mine).toBe(true);
 expect(JSON.stringify(original)).not.toContain(winner.tokenDigest);
 expect((await act(other,{action:"transfer",lease:original.lease})).status).toBe(200);
 expect((await act(winner,{action:"renew",lease:original.lease})).status).toBe(409);
 const moved=await state(other);
 expect(moved.devices).toHaveLength(2);
 expect((await act(c,{action:"transfer",lease:moved.lease})).status).toBe(409);
 expect((await act(other,{action:"remove",device:moved.devices.find(d=>!d.current)!.id})).status).toBe(200);
 expect((await act(winner,{action:"transfer",lease:moved.lease})).status).toBe(409);
 expect((await act(other,{action:"release",lease:moved.lease})).status).toBe(200);
 expect((await act(c,{action:"claim"})).status).toBe(200);
});

it("keeps both browser slots occupied after release and rejects a third browser without changing ownership", async () => {
  const { studyDevice } = await import("../src/security/study-lease.ts");
  const scope = await createContentScope(database);
  const { userId } = await createLearner(scope.certificationId);
  const now = Date.now();
  const csrfSecret = new TextEncoder().encode(secret);
  async function browser(agent: string) {
    const { tokenDigest } = await createTestSessionCredentials(database, userId, {
      now, expiresAt: now + 3_600_000,
    });
    const jar = {
      agent, cookies: null as string | null,
      set(value: string) { jar.cookies = value.split(";")[0]!; },
    };
    return {
      jar,
      run: (command: Parameters<typeof studyDevice>[3]) =>
        studyDevice(database, { userId, tokenDigest, csrfSecret }, jar, command, now),
    };
  }
  const first = await browser("Edge on Windows");
  const second = await browser("Firefox on Windows");
  const third = await browser("Chrome on Windows");
  const initial = await first.run({ action: "claim" });
  if (!initial.ok || !initial.data.lease) throw Error("First registration failed");
  const active = await second.run({ action: "transfer", lease: initial.data.lease });
  if (!active.ok || !active.data.lease) throw Error("Second registration failed");
  expect(active.data.devices).toHaveLength(2);
  const lease = active.data.lease;
  const full = { ok: false, error: "device_limit" };
  expect(await third.run({ action: "transfer", lease })).toEqual(full);
  expect(await third.run({ action: "read" })).toMatchObject({ ok: false });
  expect(await second.run({ action: "read" })).toEqual(active);
  expect((await second.run({ action: "release", lease })).ok).toBe(true);
  for (const action of ["claim", "study"] as const) {
    expect(await third.run({ action })).toEqual(full);
  }
  expect(third.jar.cookies).toBeNull();
  const idle = await second.run({ action: "status" });
  expect(idle).toMatchObject({ ok: true, data: { lease: null, mine: false } });
  if (!idle.ok) throw Error("Device status unavailable");
  expect(idle.data.devices.map(d => d.id)).toEqual(active.data.devices.map(d => d.id));
  const device = idle.data.devices.find(d => !d.current)!.id;
  expect((await second.run({ action: "remove", device })).ok).toBe(true);
  const admitted = await third.run({ action: "claim" });
  expect(admitted).toMatchObject({ ok: true, data: { mine: true } });
  expect(third.jar.cookies).toBeTruthy();
  if (!admitted.ok) throw Error("Replacement registration failed");
  expect(admitted.data.devices).toHaveLength(2);
  expect(admitted.data.devices.map(d => d.id)).not.toContain(device);
  expect((await first.run({ action: "read" })).ok).toBe(false);
});

it("requires recent authentication for new browsers and renews only at the bounded interval",async()=>{
 const {studyDevice,studyGuard,leasedDatabase}=await import("../src/security/study-lease.ts");
 const scope=await createContentScope(database);
 const learner=await createLearner(scope.certificationId);
 const p={userId:learner.userId,tokenDigest:learner.tokenDigest,csrfSecret:new TextEncoder().encode(secret)};
 let cookie="";
 const browser={cookies:null,agent:"Firefox on Windows",set:(s:string)=>{cookie=s}};
 const now=Date.now();
 const claim=await studyDevice(database,p,browser,{action:"claim"},now);
 if(!claim.ok||!claim.data.lease)throw Error("Cannot acquire");
 expect(cookie).toContain("HttpOnly");
 expect(cookie).toContain("Secure");
 const lease=claim.data.lease;
 const before=await studyDevice(database,p,browser,{action:"renew",lease},now+1000);
 if(!before.ok)throw Error("Cannot inspect");
 expect(before.data.until).toBe(claim.data.until);
 const renewed=await studyDevice(database,p,browser,{action:"renew",lease},now+660000);
 if(!renewed.ok)throw Error("Cannot renew");
 expect(renewed.data.until!).toBeGreaterThan(claim.data.until!);
 const next=await createTestSessionCredentials(database,learner.userId,{now,expiresAt:now+3600000});
 const fresh={...p,tokenDigest:next.tokenDigest};
 const recovered=await studyDevice(database,fresh,{...browser,cookies:cookie.split(";")[0]!},{action:"claim"},now+2000000);
 if(!recovered.ok)throw Error("Expected returning browser to recover");
 expect(recovered.data.devices).toHaveLength(1);
 expect(recovered.data.lease).not.toBe(lease);
 const stale=leasedDatabase(database,lease);
 const denied=await database.prepare("SELECT 1 AS allowed FROM users u WHERE u.id=? AND "+studyGuard(stale,"u.id")).bind(p.userId).first();
 expect(denied).toBeNull();
 expect(await studyDevice(database,fresh,browser,{action:"transfer",lease:recovered.data.lease!},now+2000100)).toMatchObject({ok:false,error:"verify_device"});
});

it("keeps study plans private, rejects stale writes and counts completed answers", async () => {
  const scope = await createContentScope(database);
  await publishQuestion(scope, "plan-" + crypto.randomUUID());
  const learner = await createLearner(scope.certificationId);
  const other = await createLearner(scope.certificationId);
  const ids = { certificationId: scope.certificationId, examVersionId: scope.examVersionId };
  const path = "/study-plan?" + new URLSearchParams(ids);
  const body = { ...ids, revision: 0, hours: 4, ratings: [{ domain: scope.domainId, level: 1 }] };
  const save = { method: "POST", body };
  expect((await request(learner, path, { ...save, csrf: false })).status).toBe(400);
  expect((await request(learner, path, { ...save, body: { ...body, ratings: [{ domain: "foreign", level: 2 }] } })).status).toBe(400);
  const saved = await request(learner, path, save);
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({ ...body, revision: 1 });
  expect((await request(learner, path, save)).status).toBe(409);
  expect(await (await request(other, path)).json()).toMatchObject({ revision: 0, ratings: [] });
  const practice = await createPractice(learner, scope, 1);
  expect(practice.response.status).toBe(201);
  const answer = await request(learner, "/attempts/" + practice.body.attempt.id + "/answers", {
    method: "POST", body: { expectedVersion: 1, requestId: crypto.randomUUID(), selectedOptionKey: "A" },
  });
  expect(answer.status).toBe(200);
  const restored = await request(learner, path);
  assertPrivate(restored);
  expect(await restored.json()).toMatchObject({
    ...body, revision: 1, domains: [{ id: scope.domainId, answered: 1, correct: 1, available: 1 }],
  });
  await replaceGrantExpiry(database, learner.userId, Date.now() - 1);
  expect((await request(learner, path)).status).toBe(403);
  expect((await request(learner, path, { ...save, body: { ...body, revision: 1 } })).status).toBe(403);
});

it("purges only expired learner snapshots while ordinary attempt deletes remain blocked", async () => {
  const scope = await createContentScope(database);
  await publishTimedMockQuestions(scope);
  const learner = await createLearner(scope.certificationId);
  const other = await createLearner(scope.certificationId);
  const mock = await createTimedMock(learner,scope);
  const practice = await createPractice(learner,scope,1);
  const keep = await createTimedMock(other,scope);
  expect(mock.response.status).toBe(201);
  expect(practice.response.status).toBe(201);
  expect(keep.response.status).toBe(201);
  const answer = await request(learner,"/mocks/"+mock.body.attempt.id+"/answers",{
    method:"POST",body:{expectedVersion:1,requestId:crypto.randomUUID(),position:0,selectedOptionKey:"A"},
  });
  expect(answer.status).toBe(200);
  const id = learner.userId;
  await database.batch([
    database.prepare("DELETE FROM app_sessions WHERE user_id=?").bind(id),
    database.prepare("DELETE FROM auth_identities WHERE user_id=?").bind(id),
    database.prepare("INSERT INTO auth_identities VALUES('https://app.certpath.uk/auth/email',?,?,1)").bind(id,id),
    database.prepare(`INSERT INTO learner_password_credentials(user_id,email,email_normalized,subject,created_at,updated_at)
      VALUES(?,'expiry@example.test','expiry@example.test',?,1,1)`).bind(id,id),
  ]);
  await expect(database.prepare("DELETE FROM timed_mock_items WHERE attempt_id=?").bind(mock.body.attempt.id).run()).rejects.toThrow();
  await expireInactiveLearners(env.DB);
  for (const table of ["practice_attempts","timed_mock_attempts"]) {
    expect(await database.prepare("SELECT 1 FROM "+table+" WHERE user_id=?").bind(id).first()).toBeNull();
  }
  expect(await database.prepare("SELECT 1 FROM timed_mock_items WHERE attempt_id=?").bind(keep.body.attempt.id).first()).toBeTruthy();
});
