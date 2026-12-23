import {alertQuerySchema} from "@certpath/contracts";
import {studentAlerts} from "./student-alerts.ts";
import {staffSecuritySchema} from "@certpath/contracts"
import {staffSecurity} from "./staff-security.ts"
import {lifecycleSchema} from "@certpath/contracts"
import {lifecycle} from "./staff-lifecycle.ts"
import {staffAccessSchema} from "@certpath/contracts"
import {changeStaffAccess} from "./staff-access.ts"
import { toolReadSchema, toolWriteSchema } from "@certpath/contracts";
import { readTools, writeTool } from "./admin-tools.ts";
import { sandboxOrigin } from "./security/staging-gate.ts";
import { Hono, type Context } from "hono";
import {
  operationsQuerySchema, operationsSchema,
  proEnablementMutationResponseSchema,
  proEnablementRequestSchema,
  proEnablementResponseSchema,
} from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";
import {
  requireCapability,
  type StaffRequester,
} from "./security/staff-request.ts";
import {
  readStaffSecurityConfiguration,
  type StaffSecurityBindings,
  type StaffSecurityConfiguration,
} from "./security/staff-configuration.ts";
import {
  constantTimeEqual,
  createCsrfToken,
} from "./security/http-session.ts";
import {
  readProEnablementDetail,
  recordProEnablement,
  type ProEnablementWriteFailure,
} from "./security/pro-enablement.ts";

// Global Admin reporting and Pro enablement.
//
// This is a **commercial** act, not a content one, so it is Global Admin only
// and uses `globalAdminGuard` inside the write. `certificationGuard` is
// deliberately not used: it admits an assigned Manager.
//
// `commerce.read` guards the read and `access.grant` the write - both already
// exist in the capability matrix and both are Global Admin only, so this router
// adds no capability names. Every response is private, non-indexable and carries
// a request id, mirroring the learner-support surface.
//
// Rules: docs/decisions/0003-pricing-pro-and-refunds.md,
// docs/decisions/0004-staff-capabilities-and-learner-data.md and
// docs/admin-capabilities.md.

type ApiBindings = StaffSecurityBindings & {
  DB: SecurityDatabase;
  STAGING_SANDBOX_EXAM?: string;
};

interface AdminCommerceVariables {
  requestId: string;
  configuration: StaffSecurityConfiguration;
}

type AdminCommerceContext = Context<{
  Bindings: ApiBindings;
  Variables: AdminCommerceVariables;
}>;

const SMALL_JSON_BODY_MAX_BYTES = 24 * 1024;

function errorResponse(
  context: AdminCommerceContext,
  status: number,
  code: string,
): Response {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Request-Id": context.get("requestId"),
    Pragma: "no-cache",
    "Content-Type": "application/json; charset=utf-8",
  });
  return new Response(
    JSON.stringify({ error: { code, requestId: context.get("requestId") } }),
    { status, headers },
  );
}

function validationResponse(
  context: AdminCommerceContext,
  issues: Array<{ path: PropertyKey[]; code: string }>,
): Response {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Request-Id": context.get("requestId"),
    Pragma: "no-cache",
    "Content-Type": "application/json; charset=utf-8",
  });
  return new Response(
    JSON.stringify({
      error: {
        code: "validation_error",
        requestId: context.get("requestId"),
        issues: issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          code: issue.code,
        })),
      },
    }),
    { status: 400, headers },
  );
}

async function readJsonBody<T>(
  context: AdminCommerceContext,
  schema: {
    safeParse: (
      input: unknown,
    ) =>
      | { success: true; data: T }
      | {
          success: false;
          error: { issues: Array<{ path: PropertyKey[]; code: string }> };
        };
  },
): Promise<{ value: T } | { response: Response }> {
  const contentType = context.req.header("Content-Type")?.trim().toLowerCase();
  if (
    contentType !== "application/json" &&
    contentType !== "application/json; charset=utf-8"
  ) {
    return { response: errorResponse(context, 400, "unsupported_media_type") };
  }
  const declaredLength = context.req.header("Content-Length");
  if (declaredLength !== undefined) {
    if (!/^\d+$/.test(declaredLength)) {
      return { response: errorResponse(context, 400, "invalid_content_length") };
    }
    if (Number(declaredLength) > SMALL_JSON_BODY_MAX_BYTES) {
      return { response: errorResponse(context, 413, "payload_too_large") };
    }
  }
  const raw = context.req.raw.body;
  if (!raw) return { response: errorResponse(context, 400, "validation_error") };

  const reader = raw.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    total += result.value.byteLength;
    if (total > SMALL_JSON_BODY_MAX_BYTES) {
      await reader.cancel();
      return { response: errorResponse(context, 413, "payload_too_large") };
    }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { response: errorResponse(context, 400, "validation_error") };
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    return { response: validationResponse(context, parsed.error.issues) };
  }
  return { value: parsed.data };
}

function writeFailureResponse(
  context: AdminCommerceContext,
  reason: ProEnablementWriteFailure,
): Response {
  switch (reason) {
    case "invalid-input":
      return errorResponse(context, 400, "validation_error");
    case "unauthorized":
      return errorResponse(context, 401, "unauthenticated");
    case "certification-not-found":
      return errorResponse(context, 404, "certification_not_found");
    case "conflict":
      return errorResponse(context, 409, "conflict");
  }
}

function validPathId(
  context: AdminCommerceContext,
  value: string,
): string | Response {
  return /^[a-zA-Z0-9:_-]{1,128}$/.test(value)
    ? value
    : errorResponse(context, 400, "validation_error");
}

function requirementFailureResponse(
  context: AdminCommerceContext,
  reason: string,
): Response {
  switch (reason) {
    case "invalid-session":
    case "not-staff":
      return errorResponse(context, 401, "unauthenticated");
    case "mfa-policy-unconfigured":
    case "mfa-policy-invalid":
      return errorResponse(context, 503, "service_unavailable");
    case "insufficient-role":
    case "unknown-capability":
    case "resource-kind-mismatch":
      return errorResponse(context, 403, "insufficient_role");
    default:
      return errorResponse(context, 403, "insufficient_role");
  }
}

async function requireAdmin(
  context: AdminCommerceContext,
  capability: "commerce.read" | "access.grant" | "staff.manage" | "audit.read",
  nowMs: number,
): Promise<{ requester: StaffRequester } | { response: Response }> {
  const result = await requireCapability(
    context.env.DB,
    context.req.header("Cookie") ?? null,
    capability,
    { kind: "platform" },
    nowMs,
    context.get("configuration").policy,
  );
  return result.ok
    ? { requester: result.requester }
    : { response: requirementFailureResponse(context, result.reason) };
}

async function mutationProtection(
  context: AdminCommerceContext,
  requester: StaffRequester,
): Promise<Response | null> {
  const configuration = context.get("configuration");
  if (
    context.req.header("Origin") !== configuration.origin ||
    new URL(context.req.url).origin !== configuration.origin
  ) {
    return errorResponse(context, 400, "invalid_origin");
  }
  const supplied = context.req.header("X-CSRF-Token");
  if (!supplied || supplied.length > 64) {
    return errorResponse(context, 400, "invalid_csrf");
  }
  const expected = await createCsrfToken(
    configuration.origin,
    requester.tokenDigest,
    configuration.csrfSecret,
  );
  return constantTimeEqual(supplied, expected)
    ? null
    : errorResponse(context, 400, "invalid_csrf");
}

export function createAdminCommerceApi(now: () => number = Date.now) {
  const api = new Hono<{
    Bindings: ApiBindings;
    Variables: AdminCommerceVariables;
  }>();

  api.use("*", async (context, next) => {
    context.set("requestId", crypto.randomUUID());
    context.header("Cache-Control", "private, no-store, max-age=0");
    context.header("X-Robots-Tag", "noindex, nofollow");
    context.header("Pragma", "no-cache");
    context.header("X-Request-Id", context.get("requestId"));
    const configuration = readStaffSecurityConfiguration(context.env);
    if (!configuration) {
      return errorResponse(context, 503, "service_unavailable");
    }
    context.set("configuration", configuration);
    await next();
  });

  api.post("/alerts",async context=>{
    const time=now();
    const admin=await requireAdmin(context,"commerce.read",time);
    if("response" in admin)return admin.response;
    const audit=await requireAdmin(context,"audit.read",time);
    if("response" in audit)return audit.response;
    const denied=await mutationProtection(context,admin.requester);
    if(denied)return denied;
    const parsed=await readJsonBody(context,alertQuerySchema);
    if("response" in parsed)return parsed.response;
    const data=await studentAlerts(context.env.DB,parsed.value,time,admin.requester,context.get("configuration").policy);
    return data ? context.json(data) : errorResponse(context,403,"forbidden");
  });

  api.post("/tools", async (context) => {
    const time=now();
    const admin=await requireAdmin(context,"commerce.read",time);
    if ("response" in admin) return admin.response;
    const denied=await mutationProtection(context,admin.requester);
    if(denied)return denied;
    const parsed=await readJsonBody(context,toolReadSchema);
    if("response" in parsed)return parsed.response;
    const query=parsed.value;
    if(query.view==="Audit"||query.view==="Staff"){
      const auth=await requireAdmin(context,query.view==="Audit"?"audit.read":"staff.manage",time);
      if("response" in auth)return auth.response;
    }
    return context.json(await readTools(context.env.DB,query,time,context.env.STAGING_SANDBOX_EXAM,admin.requester,context.get("configuration").policy));
  });

  api.post("/staff-security",async context=>{
    const time=now()
    const admin=await requireAdmin(context,"staff.manage",time)
    if("response" in admin)return admin.response
    const denied=await mutationProtection(context,admin.requester)
    if(denied)return denied
    if(context.env.PUBLIC_SITE_ORIGIN!==sandboxOrigin||context.env.verifiedPilotAccess!==true||context.env.STAGING_ADMIN_ACCESS!=="true")return errorResponse(context,403,"sandbox_only")
    const parsed=await readJsonBody(context,staffSecuritySchema)
    if("response" in parsed)return parsed.response
    const result=await staffSecurity(context.env.DB,admin.requester,context.get("configuration").policy,time,parsed.value)
    context.header("Cache-Control","no-store")
    return result?context.json(result):errorResponse(context,409,"conflict")
  })

  api.post("/staff-lifecycle",async context=>{
    const time=now()
    const admin=await requireAdmin(context,"staff.manage",time)
    if("response" in admin)return admin.response
    const denied=await mutationProtection(context,admin.requester)
    if(denied)return denied
    if(context.env.PUBLIC_SITE_ORIGIN!==sandboxOrigin||context.env.verifiedPilotAccess!==true||context.env.STAGING_ADMIN_ACCESS!=="true")return errorResponse(context,403,"sandbox_only")
    const parsed=await readJsonBody(context,lifecycleSchema)
    if("response" in parsed)return parsed.response
    const result=await lifecycle(context.env.DB,admin.requester,context.get("configuration").policy,time,parsed.value)
    context.header("Cache-Control","no-store")
    return result?context.json(result):errorResponse(context,409,"conflict")
  })

  api.post("/staff-access",async context=>{
    const time=now()
    const admin=await requireAdmin(context,"staff.manage",time)
    if("response" in admin)return admin.response
    const denied=await mutationProtection(context,admin.requester)
    if(denied)return denied
    if(context.env.PUBLIC_SITE_ORIGIN!==sandboxOrigin||context.env.verifiedPilotAccess!==true||context.env.STAGING_ADMIN_ACCESS!=="true")return errorResponse(context,403,"sandbox_only")
    const parsed=await readJsonBody(context,staffAccessSchema)
    if("response" in parsed)return parsed.response
    const applied=await changeStaffAccess(context.env.DB,admin.requester,context.get("configuration").policy,time,parsed.value)
    return applied?context.json({applied:true}):errorResponse(context,409,"conflict")
  })

  api.post("/tools/change", async (context) => {
    const time=now();
    const admin=await requireAdmin(context,"access.grant",time);
    if("response" in admin)return admin.response;
    const denied=await mutationProtection(context,admin.requester);
    if(denied)return denied;
    const parsed=await readJsonBody(context,toolWriteSchema);
    if("response" in parsed)return parsed.response;
    const input=parsed.value;
    if(["assign","unassign","logout"].includes(input.action)){
      const auth=await requireAdmin(context,"staff.manage",time);
      if("response" in auth)return auth.response;
    }
    if(context.env.PUBLIC_SITE_ORIGIN!==sandboxOrigin || context.env.PAYMENT_PROVIDER!=="stripe-test" ||
       context.env.verifiedPilotAccess!==true || context.env.STAGING_ADMIN_ACCESS!=="true")
      return errorResponse(context,403,"sandbox_only");
    const applied=await writeTool(context.env.DB,input,time,context.env.STAGING_SANDBOX_EXAM,admin.requester,context.get("configuration").policy);
    return applied?context.json({applied:true}):errorResponse(context,409,"conflict");
  });

  api.get("/operations", async (context) => {
    const asOf = now();
    const admin = await requireAdmin(context, "commerce.read", asOf);
    if ("response" in admin) return admin.response;
    const filters = operationsQuerySchema.safeParse(context.req.query());
    if (!filters.success) return errorResponse(context, 400, "validation_error");
    const { status, page = 1 } = filters.data;
    const db = context.env.DB;
    // A single D1 batch keeps totals and the current page on the same snapshot.
    // Student identifiers stay out of the report. Opening a record requires audited lookup.
    const [summary, coverage, totals, orders, revenue, activity] = await db.batch([
      db.prepare(`SELECT COUNT(*) AS learners,
        COUNT(CASE WHEN u.status='active' AND EXISTS (
          SELECT 1 FROM learner_access_grants g WHERE g.user_id=u.id
          AND g.feature='standard' AND g.revoked_at IS NULL
          AND g.starts_at<=? AND g.expires_at>?) THEN 1 END) AS activeStudents
        FROM users u WHERE NOT EXISTS (SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)`).bind(asOf, asOf),
      db.prepare(`WITH windows AS (
        SELECT g.user_id,g.certification_id,g.feature,g.starts_at,g.expires_at,
          MAX(g.expires_at) OVER (PARTITION BY g.user_id,g.certification_id,g.feature
            ORDER BY g.starts_at,g.expires_at,g.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS priorEnd
        FROM learner_access_grants g JOIN users u ON u.id=g.user_id
        WHERE g.revoked_at IS NULL AND g.expires_at>? AND u.status='active'
          AND NOT EXISTS (SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)
      ), periods AS (
        SELECT *, SUM(CASE WHEN starts_at>priorEnd THEN 1 ELSE 0 END)
          OVER (PARTITION BY user_id,certification_id,feature ORDER BY starts_at,expires_at) AS gap
        FROM windows
      ), currentCoverage AS (
        SELECT user_id,certification_id,feature,MAX(expires_at) AS ends
        FROM periods WHERE gap=0 GROUP BY user_id,certification_id,feature HAVING MIN(starts_at)<=?
      )
      SELECT certification_id AS certificationId,c.display_name AS exam,feature,COUNT(*) AS students,
        SUM(CASE WHEN ends<=? THEN 1 ELSE 0 END) AS expiring
      FROM currentCoverage JOIN certifications c ON c.id=certification_id
      GROUP BY certification_id,feature ORDER BY exam,feature`).bind(asOf,asOf,asOf+30*86400000),
      db.prepare(`SELECT provider,currency,status,COUNT(*) AS orders,SUM(total_minor) AS amount
        FROM commerce_checkouts GROUP BY provider,currency,status ORDER BY provider,currency,status`),
      db.prepare(`SELECT o.id,c.display_name AS exam,o.sku,o.provider,o.status,
        o.total_minor AS amount,o.currency,o.created_at AS created,o.paid_at AS paid,
        o.provider_session_id IS NOT NULL AS linked
        FROM commerce_checkouts o JOIN certifications c ON c.id=o.certification_id
        WHERE (? IS NULL OR o.status=?) ORDER BY o.created_at DESC,o.id DESC LIMIT 21 OFFSET ?`)
        .bind(status ?? null,status ?? null,(page-1)*20),
      // UTC day buckets across all pages. Keep currencies and providers separate.
      db.prepare(`SELECT CAST(paid_at / 86400000 AS INTEGER) AS day,provider,currency,
          SUM(total_minor) AS amount FROM commerce_checkouts
        WHERE status='paid' AND paid_at BETWEEN ? AND ?
        GROUP BY day,provider,currency ORDER BY day,provider,currency`)
        .bind((Math.floor(asOf / 86400000) - 29) * 86400000, asOf),
      db.prepare(`WITH events AS (
        SELECT user_id,certification_id,'practice' AS kind,created_at AS at FROM practice_attempts WHERE state!='creating'
        UNION ALL SELECT user_id,certification_id,'mock',started_at FROM timed_mock_attempts WHERE state!='creating'
        UNION ALL SELECT id,NULL,'joined',created_at FROM users
      )
      SELECT kind,at,c.display_name AS exam FROM events e
      LEFT JOIN certifications c ON c.id=e.certification_id
      WHERE at<=? AND NOT EXISTS (SELECT 1 FROM staff_roles s WHERE s.user_id=e.user_id)
      ORDER BY at DESC,kind,exam LIMIT 5`).bind(asOf),
    ]);
    const rows = orders?.results as Array<Record<string, unknown>>;
    return context.json(operationsSchema.parse({
      asOf, ...(summary?.results?.[0] as object), coverage: coverage?.results, totals: totals?.results,
      revenue: revenue?.results, activity: activity?.results,
      orders: rows.slice(0,20).map(row => ({...row, linked: row.linked === 1})), more: rows.length>20,
    }));
  });

  api.get(
    "/certifications/:certificationId/pro-enablement",
    async (context) => {
      const certificationId = validPathId(
        context,
        context.req.param("certificationId"),
      );
      if (certificationId instanceof Response) return certificationId;
      const admin = await requireAdmin(context, "commerce.read", now());
      if ("response" in admin) return admin.response;

      const detail = await readProEnablementDetail(
        context.env.DB,
        certificationId,
      );
      if (!detail) {
        return errorResponse(context, 404, "certification_not_found");
      }
      return context.json(
        proEnablementResponseSchema.parse({
          certificationId,
          enabled: detail.record?.enabled ?? false,
          effectiveAt: detail.record?.effectiveAt ?? null,
          history: detail.history,
        }),
      );
    },
  );

  api.post(
    "/certifications/:certificationId/pro-enablement",
    async (context) => {
      const certificationId = validPathId(
        context,
        context.req.param("certificationId"),
      );
      if (certificationId instanceof Response) return certificationId;
      const admin = await requireAdmin(context, "access.grant", now());
      if ("response" in admin) return admin.response;
      const csrfFailure = await mutationProtection(context, admin.requester);
      if (csrfFailure) return csrfFailure;

      const body = await readJsonBody(context, proEnablementRequestSchema);
      if ("response" in body) return body.response;

      const operationId = `api:pro-enablement:${crypto.randomUUID()}`;
      const applied = await recordProEnablement(context.env.DB, {
        actor: {
          tokenDigest: admin.requester.tokenDigest,
          userId: admin.requester.userId,
        },
        certificationId,
        mutation: {
          enabled: body.value.enabled,
          reason: body.value.reason,
          operationId,
          now: now(),
        },
        policy: context.get("configuration").policy,
      });
      if (!applied.ok) return writeFailureResponse(context, applied.reason);
      return context.json(
        proEnablementMutationResponseSchema.parse({
          certificationId,
          enabled: applied.record.enabled,
          effectiveAt: applied.record.effectiveAt,
          operationId: applied.operationId,
        }),
      );
    },
  );

  return api;
}
