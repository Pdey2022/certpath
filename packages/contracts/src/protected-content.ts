import { z } from "zod";

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9:_-]+$/);
const key = (maximum: number) =>
  z.string().trim().min(1).max(maximum).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/);
const boundedText = (minimum: number, maximum: number) =>
  z.string().trim().min(minimum).max(maximum);
const safeInteger = z.number().int().safe();

export const questionContentSchema = z
  .object({
    stem: boundedText(5, 4000),
    difficulty: z.enum(["easy", "medium", "hard"]),
    sourceReference: boundedText(1, 1000),
    licenseReference: boundedText(1, 200),
    options: z
      .array(
        z
          .object({
            key: key(32),
            text: boundedText(1, 1000),
            correct: z.boolean(),
            explanation: boundedText(1, 3000),
          })
          .strict(),
      )
      .min(2)
      .max(8),
  })
  .strict();

/**
 * Certification roots are permanent: `certifications_no_update` and
 * `certifications_no_delete` refuse every later change, so a value this schema
 * lets through is a value the platform has to live with.
 *
 * The rules below mirror `createCertificationRoot`'s own check field by field
 * rather than inventing nicer ones, and `apps/api/src/protected-content.ts`
 * holds a compile-time assertion that the two input shapes cannot drift. Two
 * consequences worth knowing:
 *
 * - `displayName` is bounded on its raw length and required to be non-blank
 *   after trimming, which is exactly what the mutation checks. Trimming here
 *   would accept a 200-character body the mutation rejects.
 * - `slug` has no length bound because the mutation has none; the only
 *   route-level bound is the 24 KiB JSON body cap. A real bound belongs in the
 *   mutation and a `CHECK` constraint, not on one side of the wire alone.
 */
export const createCertificationRequestSchema = z
  .object({
    id,
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    displayName: z
      .string()
      .max(160)
      .refine((value) => value.trim().length > 0),
  })
  .strict();

export type CreateCertificationRequest = z.infer<
  typeof createCertificationRequestSchema
>;

export const createExamVersionRequestSchema = z
  .object({
    versionKey: key(80),
    title: boundedText(1, 160),
    syllabusReference: boundedText(1, 500),
    effectiveFrom: safeInteger.nullable().optional(),
    effectiveUntil: safeInteger.nullable().optional(),
  })
  .strict();

export const createDomainRequestSchema = z
  .object({
    domainKey: key(80),
    title: boundedText(1, 160),
    meaning: boundedText(1, 2000),
    order: safeInteger.nonnegative(),
  })
  .strict();

export const createTopicRequestSchema = z
  .object({
    topicKey: key(80),
    title: boundedText(1, 160),
    meaning: boundedText(1, 2000),
    order: safeInteger.nonnegative(),
  })
  .strict();

export const createQuestionRequestSchema = z
  .object({
    questionKey: key(120),
    domainId: id,
    topicId: id,
    content: questionContentSchema,
  })
  .strict();

export const createQuestionRevisionRequestSchema = z
  .object({
    domainId: id,
    topicId: id,
    expectedLockVersion: safeInteger.positive(),
    content: questionContentSchema,
  })
  .strict();

export const emptyMutationRequestSchema = z.object({}).strict();

export const questionReviewRequestSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    notes: boundedText(1, 3000),
  })
  .strict();

export const publishQuestionRequestSchema = z
  .object({
    revisionId: id,
    expectedPointerVersion: safeInteger.positive().nullable(),
  })
  .strict();

export const retireQuestionRequestSchema = z
  .object({
    expectedPointerVersion: safeInteger.positive(),
  })
  .strict();

export const exportQuerySchema = z
  .object({
    cursor: id.optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(safeInteger.positive().max(100))
      .optional()
      .transform((value) => value ?? 100),
  })
  .strict();

const contentPageQueryFields = {
  cursor: id.optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(safeInteger.positive().max(50))
    .optional()
    .transform((value) => value ?? 25),
};

export const contentPageQuerySchema = z
  .object(contentPageQueryFields)
  .strict();

export const questionPageQuerySchema = z
  .object({
    ...contentPageQueryFields,
    domainId: id,
    topicId: id,
    questionId: id.optional(),
    search: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

function contentPageSchema<T extends z.ZodType>(item: T) {
  return z
    .object({
      items: z.array(item),
      nextCursor: id.nullable(),
    })
    .strict();
}

export const certificationListResponseSchema = contentPageSchema(
  z.object({ id, slug: z.string(), displayName: z.string() }).strict(),
);

export const examVersionListResponseSchema = contentPageSchema(
  z.object({ id, versionKey: z.string(), title: z.string() }).strict(),
);

export const domainListResponseSchema = contentPageSchema(
  z.object({
    id,
    domainKey: z.string(),
    title: z.string(),
    order: safeInteger.nonnegative(),
  }).strict(),
);

export const topicListResponseSchema = contentPageSchema(
  z.object({
    id,
    topicKey: z.string(),
    title: z.string(),
    order: safeInteger.nonnegative(),
  }).strict(),
);

export const questionListResponseSchema = contentPageSchema(
  z.object({
    id,
    questionKey: z.string(),
    currentRevisionId: id,
    revisionNumber: safeInteger.positive(),
    lockVersion: safeInteger.positive(),
    stem: z.string(),
    workflowState: z.string(),
  }).strict(),
);

const bankScope = z.object({
  certificationId: id, certification: z.string(), examVersionId: id, version: z.string(),
  domainId: id, domain: z.string(), topicId: id, topic: z.string(),
  difficulty: z.enum(["easy", "medium", "hard"]), workflowState: z.string(),
}).strict();

export const bankQuerySchema = z.object({
  ...contentPageQueryFields,
  certificationId: id.optional(), examVersionId: id.optional(),
  domainId: id.optional(), topicId: id.optional(),
  difficulty: bankScope.shape.difficulty.optional(),
  workflowState: z.enum(["draft","submitted","approved","rejected","published","retired","superseded"]).optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict();

export const bankResponseSchema = z.object({
  items: z.array(bankScope.extend(questionListResponseSchema.shape.items.element.shape)),
  nextCursor: id.nullable(),
  groups: z.array(bankScope.extend({ count: safeInteger })),
  coverage: z.array(bankScope.omit({ difficulty: true, workflowState: true }).extend({
    topicId: id.nullable(), topic: z.string().nullable(),
    published: safeInteger.nonnegative(), unsealed: safeInteger.nonnegative(),
    newer: safeInteger.nonnegative(), easy: safeInteger.nonnegative(),
    medium: safeInteger.nonnegative(), hard: safeInteger.nonnegative(),
  })),
}).strict();

export const questionRevisionListResponseSchema = contentPageSchema(
  z.object({
    id,
    revisionNumber: safeInteger.positive(),
    workflowState: z.string(),
    createdAt: safeInteger,
  }).strict(),
);

export const protectedPathIdSchema = id;

export const csrfResponseSchema = z
  .object({ csrfToken: z.string().regex(/^v1\.[A-Za-z0-9_-]{43}$/) })
  .strict();

export const createdIdResponseSchema = z.object({ id }).strict();

export const createdDraftResponseSchema = z
  .object({
    questionId: id,
    revisionId: id,
    revisionNumber: safeInteger.positive(),
  })
  .strict();

export const createdRevisionResponseSchema = z
  .object({
    revisionId: id,
    revisionNumber: safeInteger.positive(),
  })
  .strict();

export const questionRevisionResponseSchema = z
  .object({
    revisionId: id,
    questionId: id,
    certificationId: id,
    examVersionId: id,
    domainId: id,
    topicId: id,
    revisionNumber: safeInteger.positive(),
    lockVersion: safeInteger.positive(),
    stem: z.string(),
    difficulty: z.enum(["easy", "medium", "hard"]),
    sourceReference: z.string(),
    licenseReference: z.string(),
    workflowState: z.string(),
    options: z.array(
      z
        .object({
          key: z.string(),
          order: safeInteger.positive(),
          text: z.string(),
          correct: z.boolean(),
          explanation: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export const revisionIdResponseSchema = z.object({ revisionId: id }).strict();
export const reviewIdResponseSchema = z.object({ reviewId: id }).strict();
export const pointerVersionResponseSchema = z
  .object({ pointerVersion: safeInteger.positive() })
  .strict();

export const questionPublicationResponseSchema = z
  .object({
    questionId: id,
    publication: z
      .object({
        revisionId: id,
        state: z.enum(["published", "retired"]),
        pointerVersion: safeInteger.positive(),
        changedAt: safeInteger,
      })
      .strict()
      .nullable(),
  })
  .strict();

export const importPreviewSummarySchema = z
  .object({
    parsedRows: safeInteger.nonnegative(),
    validRows: safeInteger.nonnegative(),
    invalidRows: safeInteger.nonnegative(),
  })
  .strict();

export const importPreviewResponseSchema = z
  .object({
    importId: id,
    formatVersion: z.literal("certpath-question-v1"),
    expiresAt: safeInteger,
    summary: importPreviewSummarySchema,
  })
  .strict();

export const importConfirmationResponseSchema = z
  .object({
    importId: id,
    questionIds: z.array(id),
    revisionIds: z.array(id),
    questionKeys: z.array(z.string()),
  })
  .strict();

export interface ProtectedContentApiError {
  error: {
    code: string;
    requestId: string;
    issues?: Array<{ path: string; code: string }>;
    summary?: z.infer<typeof importPreviewSummarySchema>;
  };
}

export const examProfileSchema = z.object({
  certificationId: id,
  versionId: id.nullable(),
  revision: safeInteger.nonnegative(),
  title: boundedText(1,160),
  provider: boundedText(0,120),
  description: boundedText(0,2000),
  stage: z.enum(["draft","ready","archived"]),
}).strict();

export const examCatalogueSchema = z.object({
  entries: z.array(examProfileSchema.extend({
    code: z.string(),
    reference: z.string(),
    effectiveFrom: safeInteger.nullable(),
    effectiveUntil: safeInteger.nullable(),
    domains: safeInteger.nonnegative(),
    questions: safeInteger.nonnegative(),
    published: safeInteger.nonnegative(),
    updated: safeInteger,
  })),
}).strict();

const blueprintWeight = z.object({domainId:id, points:safeInteger.min(1).max(10000)}).strict();
const blueprintEdit = z.object({
  itemId:id, title:boundedText(1,160), meaning:boundedText(1,2000), order:safeInteger.nonnegative(),
}).strict();
const planFields = {
  target:safeInteger.min(1).max(100000),
  weights:z.array(blueprintWeight).min(1).max(250)
};
export const blueprintChangeSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("plan"),revision:safeInteger.nonnegative(),...planFields}).strict(),
  blueprintEdit.extend({kind:z.literal("domain"),revision:safeInteger.nonnegative()}),
  blueprintEdit.extend({kind:z.literal("topic"),revision:safeInteger.nonnegative()}),
]).refine(change=>change.kind!=="plan"||(
  change.weights.reduce((sum,x)=>sum+x.points,0)===10000 &&
  new Set(change.weights.map(x=>x.domainId)).size===change.weights.length
));
export const blueprintResponseSchema=z.object({
  revision:safeInteger.nonnegative(),target:safeInteger.positive().nullable(),weights:z.array(blueprintWeight),
  items:z.array(blueprintEdit.extend({
    code:z.string(),parentId:id.nullable(),revision:safeInteger.nonnegative(),
    questions:safeInteger.nonnegative(),published:safeInteger.nonnegative(),
    easy:safeInteger.nonnegative(),medium:safeInteger.nonnegative(),hard:safeInteger.nonnegative(),
  })),
}).strict();
