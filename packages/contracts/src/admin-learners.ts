import { z } from "zod";

// Contracts for the admin learner-support surface.
//
// Nothing in this file ever carries an unmasked address except the reveal
// response, and the reveal response is the only place the address appears in any
// admin payload.

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9:_-]+$/);
const safeInteger = z.number().int().safe();
const boundedText = (minimum: number, maximum: number) =>
  z.string().trim().min(minimum).max(maximum);

export const staffCapabilitySchema = z.enum([
  "content.read",
  "content.manage",
  "learner.lookup",
  "learner.read",
  "learner.reveal",
  "learner.deactivate",
  "learner.contact.correct",
  "learner.support.email",
  "learner.support.history",
  "commerce.read",
  "access.grant",
  "staff.manage",
  "security.manage",
  "audit.read",
]);

export const staffRoleSchema = z.enum(["global_admin", "manager"]);

export const adminCapabilitiesResponseSchema = z
  .object({
    role: staffRoleSchema,
    capabilities: z.array(staffCapabilitySchema).max(32),
  })
  .strict();

export const learnerLookupRequestSchema = z
  .object({
    email: z.string().trim().email().max(254).optional(),
    userId: id.optional(),
    checkoutId: id.optional(),
  })
  .strict();

export const learnerMembershipSchema = z
  .object({
    certificationId: z.string().min(1).max(128),
    feature: z.enum(["standard", "pro"]),
    state: z.enum(["active", "grace", "expired"]),
    endsAt: safeInteger.nullable(),
  })
  .strict();

export const maskedLearnerRecordSchema = z
  .object({
    userId: id,
    accountStatus: z.enum(["active", "deactivated"]),
    suspendedUntil: safeInteger.optional(),
    maskedContact: z.string().max(254).nullable(),
    contactKind: z
      .enum(["password-credential", "sign-in-invite"])
      .nullable(),
    emailVerified: z.boolean().nullable(),
    memberships: z.array(learnerMembershipSchema).max(20),
    membershipsTruncated: z.boolean(),
    attemptCounts: z
      .object({
        practice: z.number().int().nonnegative(),
        mock: z.number().int().nonnegative(),
      })
      .strict(),
    lastActivityAt: safeInteger.nullable(),
    createdAt: safeInteger,
  })
  .strict();

export const learnerLookupResponseSchema = z
  .object({ items: z.array(maskedLearnerRecordSchema).max(1) })
  .strict();

export const learnerContactRevealResponseSchema = z
  .object({
    userId: id,
    contactKind: z.enum(["password-credential", "sign-in-invite"]),
    email: z.string().min(3).max(254),
    revealedAt: safeInteger,
    operationId: z.string().min(1).max(128),
  })
  .strict();

export const learnerDeactivateRequestSchema = z
  .object({ reason: boundedText(1, 200).refine((value) => !value.includes("@")) })
  .strict();

export const learnerDeactivateResponseSchema = z
  .object({
    userId: id,
    accountStatus: z.literal("deactivated"),
    deactivatedAt: safeInteger,
    operationId: z.string().min(1).max(128),
  })
  .strict();

export const learnerContactCorrectionRequestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    reason: boundedText(1, 200).refine((value) => !value.includes("@")),
  })
  .strict();

export const learnerContactCorrectionResponseSchema = z
  .object({
    userId: id,
    maskedContact: z.string().max(254),
    contactKind: z.literal("password-credential"),
    operationId: z.string().min(1).max(128),
  })
  .strict();

export const learnerSupportHistoryQuerySchema = z
  .object({
    limit: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .refine((value) => value >= 1 && value <= 50)
      .optional(),
    cursor: z.string().min(1).max(128).optional(),
  })
  .strict();

export const learnerSupportHistoryResponseSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            action: z.enum([
              "learner_record_viewed",
              "learner_contact_revealed",
              "learner_contact_corrected",
              "learner_deactivated",
              "learner_support_history_viewed",
            ]),
            actor: z.enum(["global_admin", "manager", "learner", "system"]),
            reason: z.string().max(500),
            occurredAt: safeInteger,
            operationId: z.string().min(1).max(128),
          })
          .strict(),
      )
      .max(50),
    nextCursor: z.string().min(1).max(128).nullable(),
  })
  .strict();

export type StaffCapability = z.infer<typeof staffCapabilitySchema>;
export type StaffRole = z.infer<typeof staffRoleSchema>;
export type AdminCapabilitiesResponse = z.infer<
  typeof adminCapabilitiesResponseSchema
>;
export type LearnerLookupRequest = z.infer<typeof learnerLookupRequestSchema>;
export type MaskedLearnerRecord = z.infer<typeof maskedLearnerRecordSchema>;
export type LearnerLookupResponse = z.infer<typeof learnerLookupResponseSchema>;
export type LearnerContactRevealResponse = z.infer<
  typeof learnerContactRevealResponseSchema
>;
export type LearnerDeactivateRequest = z.infer<
  typeof learnerDeactivateRequestSchema
>;
export type LearnerDeactivateResponse = z.infer<
  typeof learnerDeactivateResponseSchema
>;
export type LearnerContactCorrectionRequest = z.infer<
  typeof learnerContactCorrectionRequestSchema
>;
export type LearnerContactCorrectionResponse = z.infer<
  typeof learnerContactCorrectionResponseSchema
>;
export type LearnerSupportHistoryResponse = z.infer<
  typeof learnerSupportHistoryResponseSchema
>;

const count = z.number().int().nonnegative().safe();
const percentage = count.max(100);
const progressSchema = z.object({
  versions: z.array(z.object({ version: id, label: z.string() }).strict()),
  summary: z.object({
    version: id,
    total: count,
    completed: count,
    answered: count,
    correct: count,
    assigned: count,
    latest: safeInteger.nullable(),
    pro: z.enum(["eligible","standard-too-short","pro-window-active","pro-not-offered"]),
    readiness: z.object({
      current: z.boolean(), ready: z.boolean(), computed: safeInteger,
      band: z.enum(["low","medium","ready"]), mocks: count,
    }).strict().nullable(),
    domains: z.array(z.object({
      name: z.string(), answered: count, correct: count, uniqueQuestions: count, firstCorrect: count,
    }).strict()),
    attempts: z.array(z.object({
      kind: z.enum(["Practice","Timed mock","Fixed exam","Adaptive exam","Adaptive drill"]),
      updated: safeInteger, finished: safeInteger.nullable(), deadline: safeInteger.nullable(),
      answered: count, assigned: count, score: percentage.nullable(),
    }).strict()).max(10),
  }).strict().nullable(),
}).strict();

const paymentState = z.enum(["pending","paid","failed","expired","needs_support","refunded"]);
const paymentsSchema = z.object({
  possibleDuplicate: z.boolean(),
  total: count,
  orders: z.array(z.object({
    orderId: id, examId: id, exam: z.string(), sku: z.string(), provider: z.string(),
    currency: z.string().regex(/^[A-Za-z]{3}$/), amount: count, status: paymentState,
    created: safeInteger, paid: safeInteger.nullable(), expires: safeInteger,
    event: z.enum(["matched","missing","conflict","waiting"]),
    receipt: z.boolean(),
    refund: z.object({
      state:z.enum(["requested","settled","failed"]), amount:count, at:safeInteger,
    }).strict().nullable(),
    lines:z.array(z.object({
      feature:z.enum(["standard","pro"]),
      state:z.enum(["missing","active","scheduled","expired","revoked"]),
      start:safeInteger.nullable(), end:safeInteger.nullable(),
    }).strict()).max(4),
    issues:z.array(z.enum(["payment","receipt","access","refund","support","timeout"])),
  }).strict()).max(10),
}).strict();

export const studentProfileQuerySchema = z
  .object({
    page: z
      .string()
      .regex(/^[1-9]\d{0,5}$/)
      .transform(Number)
      .optional(),
    exam: id.optional(),
    payments: z.literal("1").optional(),
    status: paymentState.optional(),
    progress: z.literal("1").optional(),
    version: id.optional(),
  })
  .strict();

const studentPeriod = z
  .object({
    examId: id,
    exam: z.string(),
    plan: z.enum(["standard", "pro", "trial"]),
    start: safeInteger,
    end: safeInteger,
    cancelled: safeInteger.nullable(),
    source: z.enum([
      "purchase",
      "grant",
      "extension",
      "bundle",
      "migration",
      "trial",
      "unknown",
    ]),
  })
  .strict();

export const studentProfileSchema = z
  .object({
    userId: id,
    asOf: safeInteger,
    lastSession: safeInteger.nullable(),
    fullExams: safeInteger,
    payments: paymentsSchema.optional(),
    progress: progressSchema.optional(),
    lastExamActivity: safeInteger.nullable(),
    exams: z.array(
      z
        .object({
          id,
          name: z.string(),
          study: z.boolean(),
          adaptive: z.boolean(),
          review: z.boolean(),
          plans: z.array(
            z
              .object({
                plan: studentPeriod.shape.plan,
                state: z.enum([
                  "active",
                  "grace",
                  "expired",
                  "scheduled",
                  "cancelled",
                ]),
                start: safeInteger,
                end: safeInteger,
                graceEnd: safeInteger.nullable(),
                cancelled: safeInteger.nullable(),
                nextStart: safeInteger.nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    history: z.array(studentPeriod).max(10),
    total: safeInteger,
  })
  .strict();
export type StudentProfileData = z.infer<typeof studentProfileSchema>;

const caseText = boundedText(4,400).refine(value =>
  !/@|https?:\/\/|\b(?:password|secret|token|cvv)\b|(?:\d[ -]?){10}/i.test(value));
const noteFields = z.object({
  category:z.enum(["access","billing","learning","security","other"]),
  priority:z.enum(["normal","high","urgent"]),
  status:z.enum(["open","waiting","resolved"]),
  followUp:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
    const time=Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value;
  }).nullable(),
  text:caseText,
}).strict();
export const studentCaseCommandSchema=z.discriminatedUnion("action",[
  z.object({action:z.literal("note"),note:noteFields,previous:id.nullable()}).strict(),
  z.object({action:z.literal("suspend"),days:z.union([z.literal(1),z.literal(7),z.literal(30)]),reason:caseText}).strict(),
  z.object({action:z.literal("resume"),previous:id,reason:caseText}).strict(),
  z.object({action:z.literal("revoke"),reason:caseText}).strict(),
]);
export const studentCaseQuerySchema=z.object({
  before:z.string().regex(/^[1-9]\d{0,14}$/).transform(Number).optional(),
  filter:z.enum(["notes","outstanding","account","access","views"]).optional(),
}).strict();
export const studentCaseSchema=z.object({
  userId:id,
  hold:z.object({key:id,until:safeInteger}).strict().nullable(),
  sessions:count,
  browsers:z.array(z.object({label:z.string(),registered:safeInteger,last:safeInteger,until:safeInteger.nullable()}).strict()).max(2).default([]),
  recent:z.array(z.object({start:safeInteger,end:safeInteger,revoked:safeInteger.nullable()}).strict()).max(10),
  grants:z.array(z.object({key:z.string(),exam:z.string(),feature:z.enum(["standard","pro"]),start:safeInteger,end:safeInteger}).strict()),
  events:z.array(z.object({
    seq:count,key:z.string(),at:safeInteger,actor:z.string().nullable(),action:z.string(),reason:z.string(),
    note:noteFields.nullable(),current:z.boolean(),change:z.string().nullable(),
  }).strict()).max(40),
  next:count.nullable(),
}).strict();
export type StudentCaseData=z.infer<typeof studentCaseSchema>;

export const alertKindSchema=z.enum(["access","payment","followUp","sessions","expiry","duplicate","inactive"]);
export const alertQuerySchema=z.object({
  kind:alertKindSchema.optional(),
  page:z.number().int().min(1).max(100000),
  days:z.union([z.literal(7),z.literal(30),z.literal(90)]),
}).strict();
export const alertReportSchema=z.object({
  asOf:safeInteger, since:safeInteger,
  totals:z.array(z.object({kind:alertKindSchema,n:count}).strict()),
  active:count,studied:count,attempts:count,finished:count,
  subscriptions:z.array(z.object({exam:z.string(),feature:z.enum(["standard","pro"]),students:count,due:count}).strict()),
  cash:z.array(z.object({provider:z.string(),currency:z.string(),sales:count,refunds:count}).strict()),
  rows:z.array(z.object({
    userId:id,title:z.string(),kind:alertKindSchema,detail:z.string(),at:safeInteger,
  }).strict()).max(20),
}).strict();
export type AlertReport=z.infer<typeof alertReportSchema>;
export type AlertQuery=z.infer<typeof alertQuerySchema>;

export const studyDeviceCommand=z.discriminatedUnion("action",[
  z.object({action:z.literal("claim")}).strict(),
  z.object({action:z.literal("transfer"),lease:id}).strict(),
  z.object({action:z.literal("renew"),lease:id}).strict(),
  z.object({action:z.literal("release"),lease:id}).strict(),
  z.object({action:z.literal("remove"),device:id}).strict(),
]);
export const studyDeviceSchema=z.object({
  devices:z.array(z.object({id,label:z.string(),registered:safeInteger,last:safeInteger,
    current:z.boolean(),owner:z.boolean()}).strict()).max(2),
  lease:id.nullable(),until:safeInteger.nullable(),mine:z.boolean(),fresh:z.boolean(),
}).strict();
export type StudyDeviceState=z.infer<typeof studyDeviceSchema>;
export type StudyDeviceCommand=z.infer<typeof studyDeviceCommand>;
