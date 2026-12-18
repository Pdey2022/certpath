import {engineSettings,engineUpdate,launchRequest,launchReport} from "@certpath/contracts";
import { blueprintChangeSchema, blueprintResponseSchema, createDomainRequestSchema, createTopicRequestSchema } from "@certpath/contracts";
import { examCatalogueSchema, examProfileSchema, createCertificationRequestSchema, createdIdResponseSchema, createExamVersionRequestSchema } from "@certpath/contracts";
import { bankResponseSchema } from "@certpath/contracts";
import {
  certificationListResponseSchema,
  csrfResponseSchema,
  contentPageQuerySchema,
  createQuestionRequestSchema,
  createQuestionRevisionRequestSchema,
  createdDraftResponseSchema,
  createdRevisionResponseSchema,
  domainListResponseSchema,
  emptyMutationRequestSchema,
  examVersionListResponseSchema,
  importConfirmationResponseSchema,
  importPreviewResponseSchema,
  importPreviewSummarySchema,
  pointerVersionResponseSchema,
  publishQuestionRequestSchema,
  questionPublicationResponseSchema,
  questionListResponseSchema,
  questionPageQuerySchema,
  questionReviewRequestSchema,
  questionRevisionListResponseSchema,
  questionRevisionResponseSchema,
  retireQuestionRequestSchema,
  reviewIdResponseSchema,
  revisionIdResponseSchema,
  topicListResponseSchema,
} from "@certpath/contracts";
import type { z } from "zod";

const apiRoot = "/api/admin/content";
const pageSize = 25;

export type Certification =
  z.infer<typeof certificationListResponseSchema>["items"][number];
export type ExamVersion =
  z.infer<typeof examVersionListResponseSchema>["items"][number];
export type Domain = z.infer<typeof domainListResponseSchema>["items"][number];
export type Topic = z.infer<typeof topicListResponseSchema>["items"][number];
export type Question =
  z.infer<typeof questionListResponseSchema>["items"][number];
export type QuestionRevisionSummary =
  z.infer<typeof questionRevisionListResponseSchema>["items"][number];
export type QuestionRevision = z.infer<typeof questionRevisionResponseSchema>;
export type QuestionPublication =
  z.infer<typeof questionPublicationResponseSchema>["publication"];
export type QuestionContent = z.infer<
  typeof createQuestionRequestSchema
>["content"];
export type QuestionPage = z.infer<typeof questionListResponseSchema>;
export type ImportPreview = z.infer<typeof importPreviewResponseSchema>;
export type ImportPreviewSummary = z.infer<typeof importPreviewSummarySchema>;
export type ImportConfirmation = z.infer<typeof importConfirmationResponseSchema>;

export class ProtectedApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues: Array<{ path: string; code: string }> = [],
    readonly summary?: ImportPreviewSummary,
  ) {
    super(code);
  }
}

async function requestJson<T>(
  path: string,
  schema: { parse(input: unknown): T },
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiRoot}${path}`, {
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
    throw new ProtectedApiError(0, "network_error");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ProtectedApiError(503, "service_unavailable");
  }
  if (!response.ok) {
    const error = body as {
      error?: {
        code?: unknown;
        issues?: unknown;
        summary?: unknown;
      };
    };
    const code =
      typeof error.error?.code === "string"
        ? error.error.code
        : "service_unavailable";
    const issues = Array.isArray(error.error?.issues)
      ? error.error.issues.filter(
          (issue): issue is { path: string; code: string } =>
            issue !== null &&
            typeof issue === "object" &&
            typeof issue.path === "string" &&
            typeof issue.code === "string",
        )
      : [];
    const parsedSummary = importPreviewSummarySchema.safeParse(error.error?.summary);
    throw new ProtectedApiError(
      response.status,
      code,
      issues,
      parsedSummary.success ? parsedSummary.data : undefined,
    );
  }

  try {
    return schema.parse(body);
  } catch {
    throw new ProtectedApiError(503, "service_unavailable");
  }
}

function pagePath(
  path: string,
  input: { cursor?: string; limit?: number } = {},
): string {
  const query = new URLSearchParams({
    limit: String(input.limit ?? pageSize),
  });
  if (input.cursor) query.set("cursor", input.cursor);
  return `${path}?${query}`;
}

function safeId(value: string): string {
  return encodeURIComponent(value);
}

export async function listCertifications(cursor?: string) {
  const query = contentPageQuerySchema.parse({
    ...(cursor ? { cursor } : {}),
    limit: String(pageSize),
  });
  return requestJson(
    pagePath("/certifications", { cursor: query.cursor, limit: query.limit }),
    certificationListResponseSchema,
  );
}

export async function listExamVersions(
  certificationId: string,
  cursor?: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions`;
  return requestJson(
    pagePath(path, { cursor }),
    examVersionListResponseSchema,
  );
}

export async function listDomains(
  certificationId: string,
  examVersionId: string,
  cursor?: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/domains`;
  return requestJson(pagePath(path, { cursor }), domainListResponseSchema);
}

export async function listTopics(
  certificationId: string,
  examVersionId: string,
  domainId: string,
  cursor?: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/domains/${safeId(domainId)}/topics`;
  return requestJson(pagePath(path, { cursor }), topicListResponseSchema);
}

export async function listQuestions(
  input: {
    certificationId: string;
    examVersionId: string;
    domainId: string;
    topicId: string;
    questionId?: string;
    search?: string;
    cursor?: string;
  },
) {
  const params = questionPageQuerySchema.parse({
    domainId: input.domainId,
    topicId: input.topicId,
    ...(input.questionId ? { questionId: input.questionId } : {}),
    ...(input.search ? { search: input.search } : {}),
    ...(input.cursor ? { cursor: input.cursor } : {}),
    limit: String(pageSize),
  });
  const query = new URLSearchParams({
    domainId: params.domainId,
    topicId: params.topicId,
    limit: String(params.limit),
  });
  if (params.questionId) query.set("questionId", params.questionId);
  if (params.search) query.set("search", params.search);
  if (params.cursor) query.set("cursor", params.cursor);
  const path = `/certifications/${safeId(input.certificationId)}/exam-versions/${safeId(input.examVersionId)}/questions?${query}`;
  return requestJson(path, questionListResponseSchema);
}

export async function listQuestionRevisions(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  cursor?: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/revisions`;
  return requestJson(
    pagePath(path, { cursor }),
    questionRevisionListResponseSchema,
  );
}

export async function getQuestionRevision(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  revisionId: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/revisions/${safeId(revisionId)}`;
  return requestJson(path, questionRevisionResponseSchema);
}

export async function getQuestionPublication(
  certificationId: string,
  examVersionId: string,
  questionId: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/publication`;
  return requestJson(path, questionPublicationResponseSchema);
}

async function getCsrfToken(): Promise<string> {
  const response = await requestJson(
    "/csrf",
    csrfResponseSchema,
  );
  return response.csrfToken;
}

async function postJson<T>(
  path: string,
  input: unknown,
  requestSchema: { safeParse(value: unknown): { success: boolean; data?: unknown } },
  responseSchema: { parse(value: unknown): T },
): Promise<T> {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) throw new ProtectedApiError(400, "validation_error");
  const csrfToken = await getCsrfToken();
  return requestJson(
    path,
    responseSchema,
    {
      method: "POST",
      headers: {
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify(parsed.data),
    },
  );
}

export function createDraft(
  certificationId: string,
  examVersionId: string,
  input: z.input<typeof createQuestionRequestSchema>,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions`;
  return postJson(path, input, createQuestionRequestSchema, createdDraftResponseSchema);
}

export function createCorrection(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  input: z.input<typeof createQuestionRevisionRequestSchema>,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/revisions`;
  return postJson(
    path,
    input,
    createQuestionRevisionRequestSchema,
    createdRevisionResponseSchema,
  );
}

export function submitRevisionForReview(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  revisionId: string,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/revisions/${safeId(revisionId)}/submit`;
  return postJson(path, {}, emptyMutationRequestSchema, revisionIdResponseSchema);
}

export function reviewRevision(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  revisionId: string,
  input: z.input<typeof questionReviewRequestSchema>,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/revisions/${safeId(revisionId)}/review`;
  return postJson(path, input, questionReviewRequestSchema, reviewIdResponseSchema);
}

export function publishRevision(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  input: z.input<typeof publishQuestionRequestSchema>,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/publish`;
  return postJson(path, input, publishQuestionRequestSchema, pointerVersionResponseSchema);
}

export function retirePublication(
  certificationId: string,
  examVersionId: string,
  questionId: string,
  input: z.input<typeof retireQuestionRequestSchema>,
) {
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/questions/${safeId(questionId)}/retire`;
  return postJson(path, input, retireQuestionRequestSchema, pointerVersionResponseSchema);
}

export async function previewQuestionImport(
  certificationId: string,
  examVersionId: string,
  file: File,
): Promise<ImportPreview> {
  const csrfToken = await getCsrfToken();
  const path = `/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/import-previews`;
  return requestJson(
    path,
    importPreviewResponseSchema,
    {
      method: "POST",
      headers: {
        "Content-Type": "text/csv",
        "X-CSRF-Token": csrfToken,
      },
      body: file,
    },
  );
}

export function confirmQuestionImport(
  certificationId: string,
  importId: string,
): Promise<ImportConfirmation> {
  const path = `/certifications/${safeId(certificationId)}/import-previews/${safeId(importId)}/confirm`;
  return postJson(
    path,
    {},
    emptyMutationRequestSchema,
    importConfirmationResponseSchema,
  );
}

export async function exportPublishedQuestionPage(
  certificationId: string,
  examVersionId: string,
  cursor?: string,
): Promise<{ csv: string; nextCursor: string | null }> {
  const query = new URLSearchParams({ limit: "100" });
  if (cursor) query.set("cursor", cursor);
  let response: Response;
  try {
    response = await fetch(
      `${apiRoot}/certifications/${safeId(certificationId)}/exam-versions/${safeId(examVersionId)}/export?${query}`,
      {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "text/csv" },
      },
    );
  } catch {
    throw new ProtectedApiError(0, "network_error");
  }
  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ProtectedApiError(503, "service_unavailable");
    }
    const error = body as {
      error?: {
        code?: unknown;
        issues?: unknown;
      };
    };
    const code =
      typeof error.error?.code === "string"
        ? error.error.code
        : "service_unavailable";
    const issues = Array.isArray(error.error?.issues)
      ? error.error.issues.filter(
          (issue): issue is { path: string; code: string } =>
            issue !== null &&
            typeof issue === "object" &&
            typeof issue.path === "string" &&
            typeof issue.code === "string",
        )
      : [];
    throw new ProtectedApiError(response.status, code, issues);
  }
  if (!response.headers.get("Content-Type")?.startsWith("text/csv")) {
    throw new ProtectedApiError(503, "service_unavailable");
  }
  return {
    csv: await response.text(),
    nextCursor: response.headers.get("X-Export-Next-Cursor"),
  };
}

export type BankPage = z.infer<typeof bankResponseSchema>;
export type BankRow = BankPage["items"][number];

export function getBank(params: URLSearchParams, signal: AbortSignal) {
  return requestJson("/bank?" + params, bankResponseSchema, { signal });
}

export type ExamRecord = z.infer<typeof examCatalogueSchema>["entries"][number];
export function getExamCatalogue(signal:AbortSignal) {
  return requestJson("/exam-management",examCatalogueSchema,{signal});
}

export function addCertification(slug:string,displayName:string) {
  return postJson("/certifications",{id:crypto.randomUUID(),slug,displayName},createCertificationRequestSchema,createdIdResponseSchema);
}

export function addExamVersion(certificationId:string,body:z.input<typeof createExamVersionRequestSchema>) {
  return postJson("/certifications/"+safeId(certificationId)+"/exam-versions",body,createExamVersionRequestSchema,createdIdResponseSchema);
}

export function updateExamProfile(body:z.input<typeof examProfileSchema>) {
  return postJson("/exam-management",body,examProfileSchema,examProfileSchema);
}

export type BlueprintData=z.infer<typeof blueprintResponseSchema>;
export type BlueprintItem=BlueprintData["items"][number];
export function blueprintApi(cert:string,version:string){
  const path="/certifications/"+safeId(cert)+"/exam-versions/"+safeId(version);
  return {
    read:(signal:AbortSignal)=>requestJson(path+"/blueprint",blueprintResponseSchema,{signal}),
    engine:(signal:AbortSignal)=>requestJson(path+"/engine",engineSettings,{signal}),
    preview:(input:z.input<typeof launchRequest>)=>postJson(path+"/engine/preview",input,launchRequest,launchReport),
    configure:(input:z.input<typeof engineUpdate>)=>postJson(path+"/engine",input,engineUpdate,createdIdResponseSchema),
    save:(input:z.input<typeof blueprintChangeSchema>)=>postJson(path+"/blueprint",input,blueprintChangeSchema,createdIdResponseSchema),
    domain:(input:z.input<typeof createDomainRequestSchema>)=>postJson(path+"/domains",input,createDomainRequestSchema,createdIdResponseSchema),
    topic:(domain:string,input:z.input<typeof createTopicRequestSchema>)=>postJson(path+"/domains/"+safeId(domain)+"/topics",input,createTopicRequestSchema,createdIdResponseSchema),
  };
}

import {salesSchema,type Sales} from "@certpath/contracts"
export function examSales(id:string,body?:Sales){
 const path="/certifications/"+safeId(id)+"/sales"
 return body?postJson(path,body,salesSchema,salesSchema):requestJson(path,salesSchema)
}
