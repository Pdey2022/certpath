import { z } from "zod";
const id = z.string().regex(/^[a-zA-Z0-9:_-]{1,128}$/);
const integer = z.number().int().nonnegative().safe();
const cents = integer.min(500).max(100000);
export const terms = ["standard-3m", "standard-6m", "standard-12m"] as const;
const standard = z
  .object({
    id: z.enum(terms),
    enabled: z.boolean(),
    cents,
    discount: integer.max(90),
    version: integer,
  })
  .strict();
const date = integer.max(8640000000000000).nullable();
export const salesSchema = z
  .object({
    revision: integer,
    enabled: z.boolean(),
    opens: date,
    closes: date,
    standard: z.array(standard).length(3),
    premium: z.boolean(),
    premiumCents: cents,
    trialVersion: id.nullable(),
    trialDays: integer.min(1).max(30),
    samples: integer.max(10),
  })
  .strict()
  .refine(
    (x) =>
      x.standard.every((p, i) => p.id === terms[i]) &&
      (!x.enabled || x.standard.some((p) => p.enabled)) &&
      (x.opens === null || x.closes === null || x.opens < x.closes) &&
      (!x.samples || x.trialVersion !== null),
  );
export type Sales = z.infer<typeof salesSchema>;
export const shopSchema = z.object({
  items: z.array(
    z.object({ id, title: z.string(), samples: integer, trialDays: integer }),
  ),
});
export const trialRequest = z
  .object({ certificationId: id, position: integer.max(9) })
  .strict();
export const trialResponse = z.object({
  expires: integer,
  count: integer,
  stem: z.string(),
  options: z.array(
    z.object({
      key: z.string(),
      text: z.string(),
      correct: z.boolean(),
      explanation: z.string().nullable(),
    }),
  ),
});
