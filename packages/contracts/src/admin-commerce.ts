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
    revenue: z.array(z.object({
      day: safeInteger,
      provider: z.string(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      amount: count,
    }).strict()),
    activity: z.array(z.object({
      kind: z.enum(["practice", "mock", "joined"]),
      at: safeInteger,
      exam: z.string().nullable(),
    }).strict()).max(5),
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
