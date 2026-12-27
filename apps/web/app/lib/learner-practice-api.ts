import { planView, type planInput } from "@certpath/contracts";
import {studyDeviceSchema,studyDeviceCommand,type StudyDeviceCommand} from "@certpath/contracts";
import {engineCommand,engineResponse,type EngineCommand} from "@certpath/contracts";
import {adaptiveCommandSchema, adaptiveResponseSchema,type AdaptiveCommand} from "@certpath/contracts";
import {
  csrfResponseSchema,
  learnerDashboardResponseSchema,
  practiceAnswerRequestSchema,
  practiceAttemptListResponseSchema,
  practiceAttemptResponseSchema,
  practiceScopeResponseSchema,
  startTimedMockRequestSchema,
  startPracticeRequestSchema,
  timedMockAnswerRequestSchema,
  timedMockAttemptListResponseSchema,
  timedMockAttemptResponseSchema,
  timedMockPositionRequestSchema,
  timedMockSubmitRequestSchema,
} from "@certpath/contracts";
import type { z } from "zod";

const apiRoot = "/api/practice";
const learnerAuthApiRoot = "/api/auth/session";

export type PracticeScope = z.infer<
  typeof practiceScopeResponseSchema
>["items"][number];
export type LearnerDashboard = z.infer<typeof learnerDashboardResponseSchema>;
export type PracticeAttempt = z.infer<
  typeof practiceAttemptResponseSchema
>;
export type PracticeAttemptSummary = z.infer<
  typeof practiceAttemptListResponseSchema
>["items"][number];
export type StartPracticeInput = z.infer<typeof startPracticeRequestSchema>;
export type SubmitAnswerInput = z.infer<typeof practiceAnswerRequestSchema>;
export type TimedMockAttempt = z.infer<typeof timedMockAttemptResponseSchema>;
export type TimedMockAttemptSummary = z.infer<
  typeof timedMockAttemptListResponseSchema
>["items"][number];
export type StartTimedMockInput = z.infer<
  typeof startTimedMockRequestSchema
>;
export type TimedMockAnswerInput = z.infer<
  typeof timedMockAnswerRequestSchema
>;

export class LearnerPracticeApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function requestJson<T>(
  path: string,
  schema: { parse(value: unknown): T },
  init: RequestInit = {},
  root = apiRoot,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${root}${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new LearnerPracticeApiError(0, "network_error");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new LearnerPracticeApiError(503, "service_unavailable");
  }
  if (!response.ok) {
    if(response.status===409 && typeof window!=="undefined" && path!=="/devices")
      window.dispatchEvent(new Event("certpath-study-check"));
    const error = body as { error?: { code?: unknown } };
    throw new LearnerPracticeApiError(
      response.status,
      typeof error.error?.code === "string"
        ? error.error.code
        : "service_unavailable",
    );
  }
  try {
    return schema.parse(body);
  } catch {
    throw new LearnerPracticeApiError(503, "service_unavailable");
  }
}

async function getCsrfToken(): Promise<string> {
  return (await requestJson("/csrf", csrfResponseSchema)).csrfToken;
}

function safeId(value: string): string {
  return encodeURIComponent(value);
}

export function listPracticeScopes() {
  return requestJson("/scopes", practiceScopeResponseSchema);
}

export function getLearnerDashboard() {
  return requestJson("/dashboard", learnerDashboardResponseSchema);
}

export async function signOutLearner(): Promise<void> {
  const csrfToken = (
    await requestJson("/csrf", csrfResponseSchema, {}, learnerAuthApiRoot)
  ).csrfToken;
  let response: Response;
  try {
    response = await fetch(`${learnerAuthApiRoot}/logout`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "X-CSRF-Token": csrfToken,
      },
    });
  } catch {
    throw new LearnerPracticeApiError(0, "network_error");
  }
  if (!response.ok) {
    throw new LearnerPracticeApiError(response.status, "logout_failed");
  }
}

export function listPracticeAttempts(
  certificationId: string,
  examVersionId: string,
) {
  const query = new URLSearchParams({
    certificationId,
    examVersionId,
  });
  return requestJson(`/attempts?${query}`, practiceAttemptListResponseSchema);
}

export function getPracticeAttempt(attemptId: string) {
  return requestJson(
    `/attempts/${safeId(attemptId)}`,
    practiceAttemptResponseSchema,
  );
}

async function postJson<T>(
  path: string,
  input: unknown,
  requestSchema: { parse(value: unknown): unknown },
  responseSchema: { parse(value: unknown): T },
): Promise<T> {
  const parsed = requestSchema.parse(input);
  const csrfToken = await getCsrfToken();
  return requestJson(path, responseSchema, {
    method: "POST",
    headers: {
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(parsed),
  });
}

export function startPractice(input: StartPracticeInput) {
  return postJson(
    "/attempts",
    input,
    startPracticeRequestSchema,
    practiceAttemptResponseSchema,
  );
}

export function submitPracticeAnswer(
  attemptId: string,
  input: SubmitAnswerInput,
) {
  return postJson(
    `/attempts/${safeId(attemptId)}/answers`,
    input,
    practiceAnswerRequestSchema,
    practiceAttemptResponseSchema,
  );
}

export function listTimedMockAttempts(
  certificationId: string,
  examVersionId: string,
) {
  const query = new URLSearchParams({ certificationId, examVersionId });
  return requestJson(`/mocks?${query}`, timedMockAttemptListResponseSchema);
}

export function getTimedMockAttempt(attemptId: string) {
  return requestJson(
    `/mocks/${safeId(attemptId)}`,
    timedMockAttemptResponseSchema,
  );
}

export function startTimedMock(input: StartTimedMockInput) {
  return postJson(
    "/mocks",
    input,
    startTimedMockRequestSchema,
    timedMockAttemptResponseSchema,
  );
}

export function saveTimedMockAnswer(
  attemptId: string,
  input: TimedMockAnswerInput,
) {
  return postJson(
    `/mocks/${safeId(attemptId)}/answers`,
    input,
    timedMockAnswerRequestSchema,
    timedMockAttemptResponseSchema,
  );
}

export function saveTimedMockPosition(
  attemptId: string,
  input: z.infer<typeof timedMockPositionRequestSchema>,
) {
  return postJson(
    `/mocks/${safeId(attemptId)}/position`,
    input,
    timedMockPositionRequestSchema,
    timedMockAttemptResponseSchema,
  );
}

export function submitTimedMock(
  attemptId: string,
  input: z.infer<typeof timedMockSubmitRequestSchema>,
) {
  return postJson(
    `/mocks/${safeId(attemptId)}/submit`,
    input,
    timedMockSubmitRequestSchema,
    timedMockAttemptResponseSchema,
  );
}

export function adaptiveRequest(command: AdaptiveCommand) {
  return postJson("/adaptive", command, adaptiveCommandSchema, adaptiveResponseSchema);
}

export function engineRequest(command: EngineCommand) {
  return postJson("/engine", command, engineCommand, engineResponse);
}

export function deviceStatus(){return requestJson("/devices",studyDeviceSchema)}
export function deviceAction(command:StudyDeviceCommand){
  return postJson("/devices",command,studyDeviceCommand,studyDeviceSchema);
}

export type StudyPreferences = z.infer<typeof planView>;
export async function loadPlan(certificationId: string, examVersionId: string, input?: z.infer<typeof planInput>) {
  const query = new URLSearchParams({ certificationId, examVersionId });
  return requestJson("/study-plan?" + query, planView, input ? {
    method: "POST", body: JSON.stringify(input), headers: { "X-CSRF-Token": await getCsrfToken() },
  } : {});
}
