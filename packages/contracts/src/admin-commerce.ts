import { z } from "zod";

import { commerceCheckoutStatusSchema } from "./commerce";

// Commercial reporting exposes order references, never customer contact or payment credentials.
const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const safeInteger = z.number().int().safe();
const operationId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9:_-]+$/);

export const proEnablementActSchema = z
  .object({
    enabled: z.boolean(),
    effectiveAt: safeInteger,
    operationId,
    reason: z.string().min(1).max(200),
  })
  .strict();

export const proEnablementResponseSchema = z
  .object({
    certificationId: id,
    enabled: z.boolean(),
    effectiveAt: safeInteger.nullable(),
    history: z.array(proEnablementActSchema).max(20),
  })
  .strict();

export const proEnablementRequestSchema = z
  .object({
    enabled: z.boolean(),
    reason: z.string().trim().min(1).max(200),
  })
  .strict();

export const proEnablementMutationResponseSchema = z
  .object({
    certificationId: id,
    enabled: z.boolean(),
    effectiveAt: safeInteger,
    operationId,
  })
  .strict();

export type ProEnablementAct = z.infer<typeof proEnablementActSchema>;
export type ProEnablementResponse = z.infer<typeof proEnablementResponseSchema>;
export type ProEnablementRequest = z.infer<typeof proEnablementRequestSchema>;
export type ProEnablementMutationResponse = z.infer<
  typeof proEnablementMutationResponseSchema
>;

const count = safeInteger.nonnegative();
export const operationsQuerySchema = z
  .object({
    status: commerceCheckoutStatusSchema.optional(),
    page: z
      .string()
      .regex(/^[1-9][0-9]{0,4}$/)
      .transform(Number)
      .optional(),
  })
  .strict();

export const operationsSchema = z
  .object({
    asOf: safeInteger,
    learners: count,
    activeStudents: count,
    revenue: z.array(
      z
        .object({
          day: safeInteger,
          provider: z.string(),
          currency: z.string().regex(/^[A-Z]{3}$/),
          amount: count,
        })
        .strict(),
    ),
    activity: z
      .array(
        z
          .object({
            kind: z.enum(["practice", "mock", "joined"]),
            at: safeInteger,
            exam: z.string().nullable(),
          })
          .strict(),
      )
      .max(5),
    coverage: z.array(
      z
        .object({
          certificationId: id,
          exam: z.string(),
          feature: z.enum(["standard", "pro"]),
          students: count,
          expiring: count,
        })
        .strict(),
    ),
    totals: z.array(
      z
        .object({
          provider: z.string(),
          currency: z.string().regex(/^[A-Z]{3}$/),
          status: commerceCheckoutStatusSchema,
          orders: count,
          amount: count,
        })
        .strict(),
    ),
    orders: z
      .array(
        z
          .object({
            id,
            exam: z.string(),
            sku: id,
            provider: z.string(),
            status: commerceCheckoutStatusSchema,
            created: safeInteger,
            paid: safeInteger.nullable(),
            amount: count,
            currency: z.string().regex(/^[A-Z]{3}$/),
            linked: z.boolean(),
          })
          .strict(),
      )
      .max(20),
    more: z.boolean(),
  })
  .strict();
export type OperationsReport = z.infer<typeof operationsSchema>;

export const staffFiltersSchema=z.object({
 role:z.enum(["manager","global_admin"]).optional(),
 state:z.enum(["active","inactive","disabled","unavailable"]).optional(),
 mfa:z.enum(["enrolled","pending","none"]).optional(),
 examId:id.optional(),
 unassigned:z.boolean().optional(),
 member:id.optional()
}).strict()
export type StaffFilters=z.infer<typeof staffFiltersSchema>
export const staffInfoSchema=z.object({
 revision:z.string().optional(),
 role:z.enum(["global_admin","manager"]),
 state:z.enum(["active","inactive","disabled"]),
 mfa:z.enum(["enrolled","pending","none"]),
 joined:safeInteger,lastSession:safeInteger.nullable(),sessions:count,
 self:z.boolean()
}).strict()
export const staffTotalsSchema=z.object({total:count,admins:count,managers:count,inactive:count,matched:count}).strict()
const studentFilters = z.object({
  paidOnly: z.literal(true).optional(),
  account: z.enum(["active", "disabled"]).optional(),
  access: z.enum(["active", "expiring", "expired", "scheduled", "none", "cancelled"]).optional(),
  plan: z.enum(["standard", "pro", "trial"]).optional(),
  exam: id.optional(),
  payment: commerceCheckoutStatusSchema.optional(),
  activity: z.enum(["recent", "inactive", "never"]).optional(),
  review: z.enum(["attention", "duplicate"]).optional(),
  joinedFrom: safeInteger.optional(),
  joinedUntil: safeInteger.optional(),
  expiresFrom: safeInteger.optional(),
  expiresUntil: safeInteger.optional(),
  sort: z.enum(["newest", "oldest", "activity", "expiry"]).optional(),
}).strict();
export type StudentFilters = z.infer<typeof studentFilters>;
const studentInfo = z.object({
  activity: safeInteger.nullable(),
  duplicate: z.boolean(),
  attention: z.boolean(),
  lastPayment: commerceCheckoutStatusSchema.nullable(),
  memberships: z.array(z.object({
    exam: z.string(), plan: z.string(), state: z.string(), end: safeInteger.nullable()
  }).strict()),
}).strict();
export const toolReadSchema = z
  .object({
    view: z.enum([
      "Directory",
      "Access",
      "Refunds",
      "Prices",
      "Staff",
      "Audit",
    ]),
    students: studentFilters.optional(),
    staff:staffFiltersSchema.optional(),
    search: z.string().trim().max(254).default(""),
    page: z.number().int().min(1).max(100000).default(1),
  })
  .strict().refine(q=>q.view==="Directory"||!q.students).refine(q=>q.view==="Staff"||(!q.staff&&q.search.length<=128));
export const toolWriteSchema = z.intersection(
  z.object({
    target: id,
    reason: z.enum([
      "support",
      "correction",
      "promotion",
      "catalogue",
      "staffing",
      "security",
    ]),
  }),
  z.discriminatedUnion("action", [
    z.object({ action: z.literal("extend"), until: safeInteger }),
    z.object({ action: z.literal("cancel") }),
    z.object({
      action: z.literal("price"),
      examId: id,
      cents: z.number().int().min(500).max(100000),
      discount: z.number().int().min(0).max(90),
      version: count,
    }),
    z.object({ action: z.enum(["review", "close"]), version: count }),
    z.object({ action: z.enum(["assign", "unassign"]), examId: id }),
    z.object({ action: z.literal("logout") }),
  ]),
);
export const toolPageSchema = z
  .object({
    studentTotals: z.object({total:count,active:count,expiring:count,expired:count,attention:count,matched:count}).strict().optional(),
    staffTotals:staffTotalsSchema.optional(),
    rows: z
      .array(
        z
          .object({
            id: z.string(),
            title: z.string(),
            status: z.string(),
            detail: z.string(),
            at: safeInteger.nullable(),
            examId: z.string().optional(),
            version: count.optional(),
            cents: count.optional(),
            discount: count.optional(),
            assigned: z.array(z.string()).optional(),
            student: studentInfo.optional(),
            staff:staffInfoSchema.optional(),
            editable: z.boolean().optional(),
          })
          .strict(),
      )
      .max(20),
    exams: z.array(z.object({ id: z.string(), name: z.string() })),
    more: z.boolean(),
  })
  .strict();
export type ToolQuery = z.infer<typeof toolReadSchema>;
export type ToolAction = z.infer<typeof toolWriteSchema>;
export type ToolPage = z.infer<typeof toolPageSchema>;

export const staffAccessSchema = z.object({
 target:id,
 revision:z.string().min(1).max(256),
 previousRole:z.enum(["global_admin","manager"]),
 role:z.enum(["global_admin","manager"]),
 exams:z.array(id).max(250),
 reason:z.enum(["staffing","correction","security"]),
 confirmed:z.literal(true)
}).strict().refine(x=>new Set(x.exams).size===x.exams.length&&(x.role==="manager"||x.exams.length===0)&&(x.role!==x.previousRole||x.role==="manager"))
export type StaffAccessChange=z.infer<typeof staffAccessSchema>

const memberRef={target:id,revision:z.string().min(1).max(256)}
export const lifecycleSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("invite"),email:z.string().trim().email().max(254).toLowerCase(),role:z.enum(["global_admin","manager"]),exams:z.array(id).max(250),confirmed:z.literal(true)}).strict(),
 z.object({action:z.enum(["suspend","reactivate","reset"]),...memberRef,confirmed:z.literal(true)}).strict(),
 z.object({action:z.enum(["replace","revoke"]),id,confirmed:z.literal(true)}).strict(),
 z.object({action:z.literal("pending")}).strict(),
 z.object({action:z.literal("activity"),target:id}).strict()
])
export type Lifecycle=z.infer<typeof lifecycleSchema>
export const redeemStaffSchema=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),email:z.string().trim().email().max(254).toLowerCase(),password:z.string().min(15).max(128).refine(p=>p.trim().length>=15)}).strict()

export const staffSecuritySchema=z.discriminatedUnion("action",[
 z.object({action:z.enum(["review","export"])}).strict(),
 z.object({action:z.literal("audit"),search:z.string().trim().max(100),failures:z.boolean(),before:z.number().int().positive().safe().optional()}).strict(),
 z.object({action:z.literal("end"),target:id,session:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true)}).strict()
])
export type SecurityQuery=z.infer<typeof staffSecuritySchema>
export type StaffReview={
 at:number,build:boolean,failed:number,
 members:{id:string,email:string,role:"manager"|"global_admin",state:string,mfa:string,joined:number,last:number|null,failed:number,exams:string[]}[],
 sessions:{user:string,key:string,started:number,expires:number,method:string,verified:boolean,self:boolean}[]
}
export type StaffAuditPage={events:{seq:number,at:number,action:string,actor:string,target:string}[],more:boolean}
