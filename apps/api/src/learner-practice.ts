import { canRedeemPilotCoupon, couponCode, redeem } from "./promotions.ts";
import { planScope, planInput, planView } from "@certpath/contracts";
import { studyPlan } from "./security/practice.ts";
import {studyDeviceCommand} from "@certpath/contracts";
import {studyDevice,leasedDatabase} from "./security/study-lease.ts";
import {engine} from "./engine.ts";
import {engineCommand,engineResponse} from "@certpath/contracts";
import { adaptive } from "./adaptive.ts";
import { adaptiveCommandSchema, adaptiveResponseSchema } from "@certpath/contracts";
import { Hono, type Context } from "hono";
import {
  practiceAnswerRequestSchema,
  practiceAttemptListQuerySchema,
  practiceAttemptListResponseSchema,
  practiceAttemptResponseSchema,
  practiceScopeResponseSchema,
  learnerDashboardResponseSchema,
  startPracticeRequestSchema,
  startTimedMockRequestSchema,
  timedMockAnswerRequestSchema,
  timedMockAttemptListResponseSchema,
  timedMockAttemptResponseSchema,
  timedMockPositionRequestSchema,
  timedMockSubmitRequestSchema,
} from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";
import {
  getPracticeAttempt,
  listPracticeAttempts,
  listPracticeScopes,
  startPracticeAttempt,
  submitPracticeAnswer,
} from "./security/practice.ts";
import {
  getTimedMockAttempt,
  listTimedMockAttempts,
  saveTimedMockAnswer,
  saveTimedMockPosition,
  startTimedMock,
  submitTimedMock,
} from "./security/timed-mocks.ts";
import { getLearnerDashboard } from "./security/learner-dashboard.ts";
import {
  constantTimeEqual,
  createCsrfToken,
  sessionCookieToken,
  sessionDigest,
} from "./security/http-session.ts";
import { findActiveApplicationSession } from "./security/repository.ts";

type Bindings = {
  PILOT_COUPONS_ENABLED?: string;
  DB: SecurityDatabase;
  PUBLIC_SITE_ORIGIN?: string;
  CSRF_HMAC_SECRET?: string;
};

interface Principal {
  userId: string;
  tokenDigest: string;
  origin: string;
  csrfSecret: Uint8Array;
}

interface Variables {
  principal: Principal;
  requestId: string;
}

type PracticeContext = Context<{ Bindings: Bindings; Variables: Variables }>;

const api = new Hono<{ Bindings: Bindings; Variables: Variables }>();
const maxJsonBytes = 8 * 1024;
const pathIdSchema = /^[a-zA-Z0-9:_-]{1,128}$/;

function response(
  context: PracticeContext,
  status: number,
  code: string,
): Response {
  return context.json(
    { error: { code, requestId: context.get("requestId") } },
    status as 400 | 401 | 403 | 404 | 409 | 413 | 415 | 503,
  );
}

function readConfiguration(bindings: Bindings): {
  origin: string;
  csrfSecret: Uint8Array;
} | null {
  if (!bindings.PUBLIC_SITE_ORIGIN || !bindings.CSRF_HMAC_SECRET) return null;
  let url: URL;
  try {
    url = new URL(bindings.PUBLIC_SITE_ORIGIN);
  } catch {
    return null;
  }
  const secret = new TextEncoder().encode(bindings.CSRF_HMAC_SECRET);
  if (
    url.protocol !== "https:" ||
    url.origin !== bindings.PUBLIC_SITE_ORIGIN ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    secret.byteLength < 32
  ) {
    return null;
  }
  return { origin: bindings.PUBLIC_SITE_ORIGIN, csrfSecret: secret };
}

function setPrivateHeaders(context: PracticeContext): void {
  context.header("Cache-Control", "private, no-store, max-age=0");
  context.header("Pragma", "no-cache");
  context.header("X-Robots-Tag", "noindex, nofollow");
  context.header("X-Request-Id", context.get("requestId"));
}

api.use("*", async (context, next) => {
  context.set("requestId", crypto.randomUUID());
  setPrivateHeaders(context);
  const configuration = readConfiguration(context.env);
  if (!configuration) return response(context, 503, "service_unavailable");
  const rawToken = sessionCookieToken(context.req.header("Cookie") ?? null);
  if (!rawToken) return response(context, 401, "unauthenticated");
  const tokenDigest = await sessionDigest(rawToken);
  const session = await findActiveApplicationSession(
    context.env.DB,
    tokenDigest,
    Date.now(),
  );
  if (!session) return response(context, 401, "unauthenticated");
  context.set("principal", {
    userId: session.userId,
    tokenDigest,
    ...configuration,
  });
  await next();
});

async function protectMutation(
  context: PracticeContext,
): Promise<Response | null> {
  const principal = context.get("principal");
  if (
    context.req.header("Origin") !== principal.origin ||
    new URL(context.req.url).origin !== principal.origin
  ) {
    return response(context, 400, "invalid_origin");
  }
  const supplied = context.req.header("X-CSRF-Token");
  if (!supplied || supplied.length > 64) {
    return response(context, 400, "invalid_csrf");
  }
  const expected = await createCsrfToken(
    principal.origin,
    principal.tokenDigest,
    principal.csrfSecret,
  );
  return constantTimeEqual(supplied, expected)
    ? null
    : response(context, 400, "invalid_csrf");
}

async function readJson<T>(
  context: PracticeContext,
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
): Promise<{ value: T } | { response: Response }> {
  const contentType = context.req.header("Content-Type")?.trim().toLowerCase();
  if (
    contentType !== "application/json" &&
    contentType !== "application/json; charset=utf-8"
  ) {
    return { response: response(context, 415, "unsupported_media_type") };
  }
  const length = context.req.header("Content-Length");
  if (length !== undefined) {
    if (!/^\d+$/.test(length)) {
      return { response: response(context, 400, "validation_error") };
    }
    if (Number(length) > maxJsonBytes) {
      return { response: response(context, 413, "payload_too_large") };
    }
  }
  const body = context.req.raw.body;
  if (!body) return { response: response(context, 400, "validation_error") };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > maxJsonBytes) {
      await reader.cancel();
      return { response: response(context, 413, "payload_too_large") };
    }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { response: response(context, 400, "validation_error") };
  }
  const parsed = schema.safeParse(value);
  return parsed.success
    ? { value: parsed.data }
    : { response: response(context, 400, "validation_error") };
}

function operationFailure(
  context: PracticeContext,
  reason: string,
): Response {
  if (reason === "access-required") {
    return response(context, 403, "access_required");
  }
  if (reason === "not-found") return response(context, 404, "not_found");
  if (reason === "insufficient-questions") {
    return response(context, 409, "insufficient_questions");
  }
  if (reason === "deadline") {
    return response(context, 409, "deadline_reached");
  }
  if (reason === "invalid-answer") {
    return response(context, 400, "validation_error");
  }
  if (reason === "not-configured") {
    return response(context, 409, "mock_not_configured");
  }
  return response(context, 409, "conflict");
}

function browser(context:PracticeContext){
 return {cookies:context.req.header("Cookie")??null,agent:context.req.header("User-Agent")??"",
   set:(value:string)=>context.header("Set-Cookie",value,{append:true})};
}
async function study(context:PracticeContext,read=false){
 const result=await studyDevice(context.env.DB,context.get("principal"),browser(context),{action:read?"read":"study"});
 if(!result.ok)return response(context,409,result.error);
 if(!result.data.mine || !result.data.lease)return response(context,409,"study_elsewhere");
 return leasedDatabase(context.env.DB,result.data.lease);
}
// Only the signed-in learner's own verified credential; no lookup by requested email or ID.
api.get("/account", async context => {
 const {userId, tokenDigest, origin}=context.get("principal");
 const supplied=context.req.header("Origin");
 if(new URL(context.req.url).origin!==origin || (supplied!==undefined && supplied!==origin)) return response(context,400,"invalid_origin");
 const row=await context.env.DB.withSession("first-primary").prepare(
   `SELECT c.email FROM learner_password_credentials c
    JOIN app_sessions s ON s.user_id=c.user_id JOIN users u ON u.id=c.user_id
    WHERE c.user_id=? AND s.token_digest=? AND s.revoked_at IS NULL AND s.expires_at>?
      AND u.status='active' AND c.email_verified_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM staff_roles r WHERE r.user_id=u.id AND r.active=1)`
 ).bind(userId,tokenDigest,Date.now()).first<{email:string}>();
 // An active account without a verified password credential uses the generic account label.
 return context.json({email:row?.email??null});
});
api.get("/devices",async context=>{
 const result=await studyDevice(context.env.DB,context.get("principal"),browser(context),{action:"status"});
 return result.ok?context.json(result.data):response(context,401,result.error);
});
api.post("/devices",async context=>{
 const denied=await protectMutation(context);
 if(denied)return denied;
 const parsed=await readJson(context,studyDeviceCommand);
 if("response" in parsed)return parsed.response;
 const result=await studyDevice(context.env.DB,context.get("principal"),browser(context),parsed.value);
 return result.ok?context.json(result.data):response(context,409,result.error);
});

api.get("/csrf", async (context) => {
  const principal = context.get("principal");
  const suppliedOrigin = context.req.header("Origin");
  if (
    new URL(context.req.url).origin !== principal.origin ||
    (suppliedOrigin !== undefined && suppliedOrigin !== principal.origin)
  ) {
    return response(context, 400, "invalid_origin");
  }
  return context.json({
    csrfToken: await createCsrfToken(
      principal.origin,
      principal.tokenDigest,
      principal.csrfSecret,
    ),
  });
});

api.post("/adaptive", async (context) => {
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, adaptiveCommandSchema);
  if ("response" in parsed) return parsed.response;
  const {userId,tokenDigest} = context.get("principal");
  const checked=parsed.value.action==="list"?context.env.DB:await study(context,parsed.value.action!=="start");
  if(checked instanceof Response)return checked;
  const result = await adaptive(checked,userId,tokenDigest,parsed.value);
  if (typeof result === "string") return operationFailure(context,result);
  return context.json(adaptiveResponseSchema.parse(result));
});

api.post("/engine", async (context) => {
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, engineCommand);
  if ("response" in parsed) return parsed.response;
  const {userId,tokenDigest} = context.get("principal");
  const checked=parsed.value.action==="list"?context.env.DB:await study(context,parsed.value.action!=="start");
  if(checked instanceof Response)return checked;
  const result = await engine(checked,userId,tokenDigest,parsed.value);
  if (typeof result === "string") return operationFailure(context,result);
  return context.json(engineResponse.parse(result));
});


api.get("/scopes", async (context) => {
  const principal = context.get("principal");
  const result = await listPracticeScopes(
    context.env.DB,
    principal.userId,
    principal.tokenDigest,
    Date.now(),
  );
  return context.json(practiceScopeResponseSchema.parse(result));
});

api.on(["GET", "POST"], "/study-plan", async (context) => {
  const { userId, tokenDigest } = context.get("principal");
  const scope = planScope.safeParse(context.req.query());
  if (!scope.success) return response(context, 400, "validation_error");
  let preferences;
  if (context.req.method === "POST") {
    const denied = await protectMutation(context);
    if (denied) return denied;
    const parsed = await readJson(context, planInput);
    if ("response" in parsed) return parsed.response;
    preferences = parsed.value;
    if (preferences.certificationId !== scope.data.certificationId ||
        preferences.examVersionId !== scope.data.examVersionId) return response(context, 400, "validation_error");
  }
  const result = await studyPlan(context.env.DB, userId, tokenDigest, scope.data, preferences);
  if (!result) return response(context, 403, "access_required");
  if (result === "invalid") return response(context, 400, "validation_error");
  if (result === "conflict") return response(context, 409, "plan_changed");
  return context.json(planView.parse(result));
});

api.post("/coupon", async context => {
  if (context.env.PILOT_COUPONS_ENABLED !== "true") return response(context, 404, "unavailable");
  const denied = await protectMutation(context);
  if (denied) return denied;
  const body = await readJson(context, {
    safeParse(value: unknown) {
      const code = value && typeof value === "object" && "code" in value &&
        Object.keys(value).length === 1 ? couponCode(value.code) : null;
      return code ? { success: true as const, data: code }
        : { success: false as const };
    },
  });
  if ("response" in body) return body.response;
  const accepted = await redeem(context.env.DB, context.get("principal").tokenDigest, body.value, Date.now(), true);
  if (!accepted) return response(context, 409, "offer_unavailable");
  return context.json({ redeemed: true });
});

api.get("/dashboard", async (context) => {
  const principal = context.get("principal");
  const result = await getLearnerDashboard(
    context.env.DB,
    principal.userId,
    principal.tokenDigest,
    Date.now(),
  );
  const couponAvailable = context.env.PILOT_COUPONS_ENABLED === "true"
    ? await canRedeemPilotCoupon(context.env.DB, principal.tokenDigest, Date.now()).catch(() => false)
    : undefined;
  return context.json(learnerDashboardResponseSchema.parse({ ...result, couponAvailable }));
});

api.get("/attempts", async (context) => {
  const entries = [...new URL(context.req.url).searchParams.entries()];
  if (entries.length !== 2 || new Set(entries.map(([key]) => key)).size !== 2) {
    return response(context, 400, "validation_error");
  }
  const parsed = practiceAttemptListQuerySchema.safeParse(
    Object.fromEntries(entries),
  );
  if (!parsed.success) return response(context, 400, "validation_error");
  const principal = context.get("principal");
  const result = await listPracticeAttempts(
    context.env.DB,
    principal.userId,
    principal.tokenDigest,
    parsed.data.certificationId,
    parsed.data.examVersionId,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(practiceAttemptListResponseSchema.parse(result.value));
});

api.post("/attempts", async (context) => {
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, startPracticeRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,false);
  if(checked instanceof Response)return checked;
  const result = await startPracticeAttempt(
    checked,
    principal.userId,
    principal.tokenDigest,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(practiceAttemptResponseSchema.parse(result.value), 201);
});

api.get("/attempts/:attemptId", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const principal = context.get("principal");
  const owned=await context.env.DB.withSession("first-primary").prepare("SELECT 1 FROM practice_attempts WHERE id=? AND user_id=?").bind(attemptId,principal.userId).first();
  if(!owned)return response(context,404,"not_found");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await getPracticeAttempt(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(practiceAttemptResponseSchema.parse(result.value));
});

api.post("/attempts/:attemptId/answers", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, practiceAnswerRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await submitPracticeAnswer(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(practiceAttemptResponseSchema.parse(result.value));
});

api.get("/mocks", async (context) => {
  const entries = [...new URL(context.req.url).searchParams.entries()];
  if (entries.length !== 2 || new Set(entries.map(([key]) => key)).size !== 2) {
    return response(context, 400, "validation_error");
  }
  const parsed = practiceAttemptListQuerySchema.safeParse(
    Object.fromEntries(entries),
  );
  if (!parsed.success) return response(context, 400, "validation_error");
  const principal = context.get("principal");
  const result = await listTimedMockAttempts(
    context.env.DB,
    principal.userId,
    principal.tokenDigest,
    parsed.data.certificationId,
    parsed.data.examVersionId,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptListResponseSchema.parse(result.value));
});

api.post("/mocks", async (context) => {
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, startTimedMockRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,false);
  if(checked instanceof Response)return checked;
  const result = await startTimedMock(
    checked,
    principal.userId,
    principal.tokenDigest,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptResponseSchema.parse(result.value), 201);
});

api.get("/mocks/:attemptId", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const principal = context.get("principal");
  const owned=await context.env.DB.withSession("first-primary").prepare("SELECT 1 FROM timed_mock_attempts WHERE id=? AND user_id=?").bind(attemptId,principal.userId).first();
  if(!owned)return response(context,404,"not_found");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await getTimedMockAttempt(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    Date.now(),
    true,
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptResponseSchema.parse(result.value));
});

api.post("/mocks/:attemptId/answers", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, timedMockAnswerRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await saveTimedMockAnswer(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptResponseSchema.parse(result.value));
});

api.post("/mocks/:attemptId/position", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, timedMockPositionRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await saveTimedMockPosition(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptResponseSchema.parse(result.value));
});

api.post("/mocks/:attemptId/submit", async (context) => {
  const attemptId = context.req.param("attemptId");
  if (!pathIdSchema.test(attemptId)) {
    return response(context, 404, "not_found");
  }
  const denied = await protectMutation(context);
  if (denied) return denied;
  const parsed = await readJson(context, timedMockSubmitRequestSchema);
  if ("response" in parsed) return parsed.response;
  const principal = context.get("principal");
  const checked=await study(context,true);
  if(checked instanceof Response)return checked;
  const result = await submitTimedMock(
    checked,
    principal.userId,
    principal.tokenDigest,
    attemptId,
    parsed.value,
    Date.now(),
  );
  if (!result.ok) return operationFailure(context, result.reason);
  return context.json(timedMockAttemptResponseSchema.parse(result.value));
});

api.notFound((context) => response(context, 404, "not_found"));

api.onError((error, context) => {
  void error;
  setPrivateHeaders(context);
  console.error("Learner practice request failed", {
    requestId: context.get("requestId"),
  });
  return response(context, 503, "service_unavailable");
});

export const learnerPracticeApi = api;
